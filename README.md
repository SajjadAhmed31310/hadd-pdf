# Hadd · حدّ

**Get a PDF under an upload limit.** Set the number of bytes you can send, then either divide a document into complete page ranges or compress a scan into one file. Check the result alongside the original, one page at a time. Everything runs locally.

[**Open the app**](https://sajjadahmed31310.github.io/hadd-pdf/#en) · [**جرّب بالعربية**](https://sajjadahmed31310.github.io/hadd-pdf/#ar) · [Offline copy](https://sajjadahmed31310.github.io/hadd-pdf/index.html) · [Tests](https://github.com/SajjadAhmed31310/hadd-pdf/actions/workflows/site.yml)

[![Verify and publish](https://github.com/SajjadAhmed31310/hadd-pdf/actions/workflows/site.yml/badge.svg)](https://github.com/SajjadAhmed31310/hadd-pdf/actions/workflows/site.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-233b55)](LICENSE)

**بالعربي** · حدّد الحجم المسموح لكل ملف. إذا الموقع يقبل عدة ملفات، قسّم المستند مع الحفاظ على النص. إذا مطلوب ملف واحد وكان المستند مسحاً ضوئياً، جرّب الضغط وافحص كل صفحة بالتكبير. الضغط يحوّل الصفحات إلى صور ويفقدك البحث وتحديد النص وخصائص الإتاحة. ما ينرفع مستندك إلى خادم. احتفظ بالأصل.

## Try it in a minute

1. Open the app and choose **Try example**. Hadd generates a three-page illustrated scan on your device.
2. Start with **250 KB**. Read the rasterization warning and enable it for this sample. Select **Prepare files**.
3. Flip between pages, click either preview to enlarge and check the small type. Save the PDF and the size report. If detail is lost, raise the limit or switch to splitting.
4. For offline use, select **Download offline copy** and open the saved HTML in a current desktop browser. There are no remote fonts, analytics or CDN imports.

Upload portals have different rules. For example, [IRCC's upload guide](https://ircc.canada.ca/English/helpcentre/answer.asp?qnum=1213&top=23) describes limits as low as 2 MB. Check what your destination accepts, including whether it allows separate parts. The size check applies **to each PDF**, excluding ZIP packaging and transport overhead.

## Which mode fits?

| Situation | Method | What you get |
| --- | --- | --- |
| Already fits | Either | Exactly the original bytes |
| Multiple files accepted | Split by page | Sequential PDFs, existing page text and a JSON manifest, with optional ZIP |
| One scan required | Compress to one file | A measured image-only PDF with optional grayscale, per-page pixel dimensions and JPEG settings |
| A single page exceeds the limit | Split by page | The offending page number and its measured standalone size |
| Even the smallest tested scan exceeds the limit | Compression | Its measured size and a request to adjust the limit |

### A worked split

During browser testing a six-page synthetic PDF of 726,757 bytes with searchable labels and raster content was split under a 250,000-byte ceiling. The files were reopened independently, the page labels were extracted in order and all six pages were rendered for visual review.

| File | Pages | Bytes |
| --- | --- | ---: |
| `pages-001-002.pdf` | 1–2 | 241,944 |
| `pages-003-004.pdf` | 3–4 | 241,942 |
| `pages-005-006.pdf` | 5–6 | 241,944 |

File sizes depend on the source. Browsers can produce different JPEG encodings.

## CLI for splitting

After installing dependencies, run the following from this repository.

~~~sh
node src/cli.js document.pdf 2MB
node src/cli.js document.pdf 2MB ./new-folder
node src/cli.js document.pdf 250000B ./other-folder
~~~

The first command prints a JSON plan without writing files. An output folder must be new and its parent must exist. The CLI exits with status 2 on failure. Check the exit status before using any output. If a write is interrupted, keep the original and use a fresh folder on retry. Scan compression and preview are available in the browser.

- `MB` and `KB` are decimal. `MiB` and `KiB` use powers of 1024. Fractional bytes round down.
- A range starts at one in the manifest. The last page is inclusive. Bytes are counted after PDF serialization.

## How the size check works

[Range packing](src/fit.js) grows each candidate window exponentially, then searches a smaller interval using measured PDF bytes. Shared resources make page estimates unreliable. All accepted parts cover contiguous pages exactly once. Serialization can have small size irregularities, so the algorithm makes no claim of minimizing the file count.

[Compression](web/render.js) renders one page at a time, building a descending ladder of up to nine JPEG encodings per page. [The allocator](src/quality.js) begins with the smallest candidates, upgrades pages with weaker settings first and uses measured PDF overhead to revise the budget. The browser reopens every result to verify the page count. Neither an estimated size nor a particular compression ratio is promised.

## Boundaries

- Use plain, trusted PDFs. The browser input cap is 50 MB. Compression supports at most 60 pages, 160 MB of candidate JPEGs and a bounded canvas size. Large or unusual pages can still require substantial working memory.
- Encrypted files and detected forms, layers, actions, attachments and annotations are refused. Some apparently simple files contain links or empty form containers. Use the original for signatures and interactive workflows.
- Rebuilt documents may lose outlines, metadata, logical structure or certain font and color details. Never use this tool for redaction or as a guarantee of document authenticity. Renderers may differ. Check the downloaded PDF in a second viewer.
- The tool cannot guarantee that a destination will accept a file. Keep a backup. Processing is in memory, while downloads and browser history follow your own browser settings.

## Development

Use Node.js 22.13+ or 24 with full ICU language data.

~~~sh
npm ci --ignore-scripts
npm test
npm run build
~~~

The build produces a single standalone file in `_site/index.html`. Open it directly or serve the directory. The app includes third-party license notices, uses no analytics and does not upload input files. The GitHub Pages job publishes only the built site after tests pass.

## Contributions

Reports in English or Arabic are welcome. Include a **synthetic** example, what you expected, what happened and your browser or Node version. Do not attach private data. For rule changes add one failing example and a nearby valid case, run the suite, then check both language directions.

يمكنك إرسال بلاغ بالعربية مع مثال مصطنع يوضح المشكلة. احذف البيانات الشخصية من الأمثلة وتأكد من عدم ظهورها في لقطات الشاشة.

[MIT license](LICENSE)
