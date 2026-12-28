import sys
import pymupdf

path, number, target = sys.argv[1:]
document = pymupdf.open(path, filetype="pdf")

if document.needs_pass:
    sys.exit(5)

print(f"\npages={document.page_count}")

if int(number) <= document.page_count:
    page = document[int(number) - 1]
    scale = min(2, 2000 / max(page.rect.width, page.rect.height))
    page.get_pixmap(matrix=pymupdf.Matrix(scale, scale)).save(target)
