import os
import json
from dotenv import load_dotenv
from langchain_openai import OpenAIEmbeddings
from langchain_community.vectorstores import SupabaseVectorStore
from supabase import create_client, Client

# Load environment variables
env_path = os.path.join(os.path.dirname(__file__), "..", ".env")
load_dotenv(dotenv_path=env_path)

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY")

def embed_data():
    """Loads chunked data and uploads to Supabase via LangChain VectorStore."""
    if not all([OPENAI_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY]):
        raise ValueError("Missing OpenAI or Supabase keys for embedding/insertion.")
        
    input_file = os.path.join(os.path.dirname(__file__), "..", "data", "processed_chunks.json")
    if not os.path.exists(input_file):
        raise FileNotFoundError(f"Could not find chunks at {input_file}. Run chunk_data.py first.")
        
    with open(input_file, 'r', encoding='utf-8') as f:
        chunked_data = json.load(f)
        
    print(f"Loaded {len(chunked_data)} chunks. Preparing to embed and insert.")
    
    supabase: Client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
    embeddings = OpenAIEmbeddings()
    
    vector_store = SupabaseVectorStore(
        client=supabase,
        embedding=embeddings,
        table_name="documents",
        query_name="match_documents",
    )
    
    chunked_texts = [doc["text"] for doc in chunked_data]
    chunked_metadatas = [doc["metadata"] for doc in chunked_data]
    
    # Reduced batch size to 50 to prevent Supabase statement timeouts
    batch_size = 50
    total_batches = (len(chunked_texts) - 1) // batch_size + 1
    
    import time
    
    print("Embedding and inserting to Supabase...")
    for i in range(0, len(chunked_texts), batch_size):
        batch_texts = chunked_texts[i:i+batch_size]
        batch_metas = chunked_metadatas[i:i+batch_size]
        batch_num = i//batch_size + 1
        
        max_retries = 3
        for attempt in range(max_retries):
            try:
                print(f"Inserting batch {batch_num}/{total_batches} (Attempt {attempt+1})...")
                vector_store.add_texts(texts=batch_texts, metadatas=batch_metas)
                break
            except Exception as e:
                print(f"Error on batch {batch_num}: {e}")
                if attempt == max_retries - 1:
                    print("Max retries reached. Failing.")
                    raise e
                time.sleep(5)
                
    print("All chunks successfully inserted into Supabase!")

if __name__ == "__main__":
    try:
        embed_data()
    except Exception as e:
        print(f"An error occurred: {e}")
