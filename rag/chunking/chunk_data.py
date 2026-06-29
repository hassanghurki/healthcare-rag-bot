import os
import glob
import json
import xml.etree.ElementTree as ET
from langchain_text_splitters import RecursiveCharacterTextSplitter

DATA_DIRS = [
    "6_NINDS_QA" 
]

def parse_xml_files(base_dir):
    """Parses XML files from the MedQuAD directories."""
    documents = []
    
    for directory in DATA_DIRS:
        folder_path = os.path.join(base_dir, directory)
        if not os.path.exists(folder_path):
            continue
            
        print(f"Processing folder: {directory}")
        for filepath in glob.glob(os.path.join(folder_path, "*.xml")):
            try:
                tree = ET.parse(filepath)
                root = tree.getroot()
                
                source = root.get("source", "")
                url = root.get("url", "")
                
                focus_elem = root.find("Focus")
                focus = focus_elem.text if focus_elem is not None else ""
                
                qapairs = root.find("QAPairs")
                if qapairs is not None:
                    for pair in qapairs.findall("QAPair"):
                        question_elem = pair.find("Question")
                        answer_elem = pair.find("Answer")
                        
                        question = question_elem.text if question_elem is not None else ""
                        qtype = question_elem.get("qtype", "") if question_elem is not None else ""
                        answer = answer_elem.text if answer_elem is not None else ""
                        
                        if question:
                            doc_metadata = {
                                "source": source,
                                "url": url,
                                "focus": focus,
                                "qtype": qtype
                            }
                            text = f"Focus: {focus}\nQuestion Type: {qtype}\nQuestion: {question}\nAnswer: {answer}"
                            
                            documents.append({
                                "text": text,
                                "metadata": doc_metadata,
                                "focus": focus,
                                "question": question
                            })
            except Exception as e:
                print(f"Error parsing {filepath}: {e}")
                
    return documents

def chunk_data(documents):
    """Chunks the documents and saves them to a file."""
    print(f"Total QA pairs parsed: {len(documents)}")
    
    text_splitter = RecursiveCharacterTextSplitter(
        chunk_size=1000,
        chunk_overlap=100,
        separators=["\n\n", "\n", " ", ""]
    )
    
    chunked_data = []
    
    for doc in documents:
        splits = text_splitter.split_text(doc["text"])
        for i, split in enumerate(splits):
            if i > 0:
                context_prefix = f"Focus: {doc['focus']}\nQuestion: {doc['question']}\n[Continued] "
                final_text = context_prefix + split
            else:
                final_text = split
                
            chunked_data.append({
                "text": final_text,
                "metadata": doc["metadata"]
            })
            
    print(f"Total chunks created: {len(chunked_data)}")
    
    output_file = os.path.join(os.path.dirname(__file__), "..", "data", "processed_chunks.json")
    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(chunked_data, f, ensure_ascii=False, indent=2)
        
    print(f"Successfully saved chunks to {output_file}")

if __name__ == "__main__":
    base_data_dir = os.path.join(os.path.dirname(__file__), "..", "data")
    try:
        docs = parse_xml_files(base_data_dir)
        chunk_data(docs)
    except Exception as e:
        print(f"An error occurred: {e}")
