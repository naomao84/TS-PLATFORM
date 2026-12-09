import fitz
import sys
import json
import os

def render_pdf_to_images(pdf_path, output_dir, dpi=200, target_page=None):
    try:
        doc = fitz.open(pdf_path)
        total_pages = len(doc)
        
        metadata = {
            "source_pdf": os.path.basename(pdf_path),
            "total_pages": total_pages,
            "dpi": dpi,
            "format": "png",
            "pages": []
        }
        
        if not os.path.exists(output_dir):
            os.makedirs(output_dir)
            
        page_range = range(total_pages)
        if target_page is not None and 1 <= target_page <= total_pages:
            page_range = [target_page - 1]
            
        for i in page_range:
            filename = f"page_{i+1:04d}.png"
            out_path = os.path.join(output_dir, filename)
            
            # Resume 기능: 이미 정상적인 파일이 있으면 건너뜀
            if os.path.exists(out_path) and os.path.getsize(out_path) > 0:
                metadata["pages"].append({
                    "page_number": i + 1,
                    "image_path": out_path,
                    "status": "success",
                    "note": "skipped (already exists)"
                })
                progress = {
                    "type": "progress",
                    "current": i + 1,
                    "total": total_pages,
                    "percent": round((i + 1) / total_pages * 100, 1)
                }
                print(json.dumps(progress), flush=True)
                continue

            try:
                page = doc.load_page(i)
                pix = page.get_pixmap(dpi=dpi)
                pix.save(out_path)
                
                # 명시적 메모리 해제
                pix = None
                page = None
                
                metadata["pages"].append({
                    "page_number": i + 1,
                    "image_path": out_path,
                    "status": "success"
                })
                progress = {
                    "type": "progress",
                    "current": i + 1,
                    "total": total_pages,
                    "percent": round((i + 1) / total_pages * 100, 1)
                }
                print(json.dumps(progress), flush=True)
            except Exception as e:
                metadata["pages"].append({
                    "page_number": i + 1,
                    "status": "error",
                    "error": str(e)
                })
                error_progress = {
                    "type": "error",
                    "current": i + 1,
                    "message": str(e)
                }
                print(json.dumps(error_progress), flush=True)
                
        meta_path = os.path.join(output_dir, "metadata.json")
        with open(meta_path, "w", encoding="utf-8") as f:
            json.dump(metadata, f, ensure_ascii=False, indent=2)
            
        print(json.dumps({"type": "done", "metadata_path": meta_path}), flush=True)

    except Exception as e:
        print(json.dumps({"type": "fatal_error", "message": str(e)}), flush=True)
        sys.exit(1)

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--pdf", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--dpi", type=int, default=200)
    parser.add_argument("--page", type=int, default=None)
    args = parser.parse_args()
    
    render_pdf_to_images(args.pdf, args.out, args.dpi, args.page)
