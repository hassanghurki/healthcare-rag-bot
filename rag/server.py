import os
import json
import uvicorn
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

from langchain_openai import OpenAIEmbeddings, ChatOpenAI
from langchain_community.vectorstores import SupabaseVectorStore
from supabase import create_client, Client

# Load environment variables
load_dotenv()

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

app = FastAPI(title="Clinical RAG Backend")

# Enable CORS for the frontend which runs on a different host/port (e.g., via live server)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global variables to hold instances
supabase_client: Client = None
embeddings = None
vector_store = None
llm = None

@app.on_event("startup")
async def startup_event():
    """Initialize clients and vector store during server startup."""
    global supabase_client, embeddings, vector_store, llm
    
    supabase_client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
    embeddings = OpenAIEmbeddings(api_key=OPENAI_API_KEY)
    
    vector_store = SupabaseVectorStore(
        client=supabase_client,
        embedding=embeddings,
        table_name="documents",
        query_name="match_documents",
    )
    
    # Initialize the LLM (OpenAI)
    llm = ChatOpenAI(
        api_key=OPENAI_API_KEY,
        model="gpt-4o-mini",
        temperature=0.2
    )
    
    # Optional warmup to keep Supabase edge functions hot
    try:
        vector_store.similarity_search("warmup", k=1)
    except:
        pass
        
    print("FastAPI server initialized successfully.")

class ChatRequest(BaseModel):
    message: str

@app.post("/api/chat")
async def chat_endpoint(request: ChatRequest):
    """
    Main chat endpoint to route, retrieve, and generate a medical response.
    Streams SSE responses matching the frontend format.
    """
    user_input = request.message.strip()

    async def stream_response():
        try:
            # ---------------------------------------------------------
            # Step 1: Routing & Query Enhancing (Multi-Query Support)
            # ---------------------------------------------------------
            router_prompt = f"""You are an intelligent clinical triage assistant. Analyze the user input.
If it is small talk or a greeting, reply with [SMALLTALK] followed by a warm, brief response.
If it is a medical question, reply with [MEDICAL] followed by up to 3 distinct search queries optimized for vector database retrieval, separated by the '|' character. 
If it is a simple question, provide 1 search query. 
If it is a comparison or multi-topic question (e.g. comparing two diseases), provide a specific search query for EACH disease. Output only the tag and the text, nothing else.

User Input: {user_input}"""

            route_response = (await llm.ainvoke(router_prompt)).content.strip()
            
            # Smalltalk path
            if "[SMALLTALK]" in route_response:
                answer = route_response.replace("[SMALLTALK]", "").strip()
                yield f"data: {json.dumps({'type': 'meta', 'is_smalltalk': True})}\n\n"
                yield f"data: {json.dumps({'type': 'token', 'text': answer})}\n\n"
                yield f"data: {json.dumps({'type': 'done'})}\n\n"
                return
                
            # Medical question path
            elif "[MEDICAL]" in route_response:
                queries_str = route_response.replace("[MEDICAL]", "").strip()
                queries = [q.strip() for q in queries_str.split("|") if q.strip()]
                
                # ---------------------------------------------------------
                # Step 2: Retrieval via VectorDB (Multi-Query)
                # ---------------------------------------------------------
                all_documents = []
                seen_contents = set()
                
                for query in queries:
                    query_embedding = embeddings.embed_query(query)
                    
                    # Calling match_documents rpc to retrieve context
                    response = supabase_client.rpc("match_documents", {
                        "query_embedding": query_embedding,
                        "match_threshold": 0.5,
                        "match_count": 10
                    }).execute()
                    
                    for doc in response.data:
                        content = doc.get("content", "")
                        if content not in seen_contents:
                            seen_contents.add(content)
                            all_documents.append(content)
                
                context = "\n\n---\n\n".join(all_documents)
                
                # ---------------------------------------------------------
                # Step 3: Generation
                # ---------------------------------------------------------
                generation_prompt = f"""You are a professional medical AI. Answer using the provided clinical context. 
If the context provides ANY relevant information related to the question, synthesize it into a helpful answer.
Do NOT include any 'What is missing' commentary in your response. Just provide the information you do have.
Only if the context is COMPLETELY irrelevant to the question, say: 'I don't have sufficient information in the clinical database to answer this. Please consult a healthcare professional.' 
Do not use outside knowledge to add medical facts not present in the context.

Context:
{context}

Original Question: {user_input}"""
                
                # Send meta indicating standard retrieval
                yield f"data: {json.dumps({'type': 'meta', 'is_smalltalk': False, 'refined_query': queries[0]})}\n\n"
                
                # Stream the completion tokens back to the client
                async for chunk in llm.astream(generation_prompt):
                    token = chunk.content
                    if token:
                        yield f"data: {json.dumps({'type': 'token', 'text': token})}\n\n"
                        
                # Send the done signal
                yield f"data: {json.dumps({'type': 'done'})}\n\n"
                
            else:
                yield f"data: {json.dumps({'type': 'error', 'answer': 'Invalid routing response.'})}\n\n"
                
        except Exception as e:
            yield f"data: {json.dumps({'type': 'error', 'answer': str(e)})}\n\n"

    return StreamingResponse(stream_response(), media_type="text/event-stream")

if __name__ == "__main__":
    # Start uvicorn running on the correct port as specified in app.js
    uvicorn.run("server:app", host="0.0.0.0", port=8502, reload=True)
