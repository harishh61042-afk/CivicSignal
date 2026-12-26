# Third-party software, models and data

This is a summary of the direct runtime libraries, models and external map data used by CivicSignal. Exact npm versions are pinned in `package-lock.json`; Python versions are pinned in `backend/ai-service/requirements.txt`. Transitive packages and container images include their own notices and must be reviewed before redistribution of a deployed artifact.

## Application libraries

| Component | License | Upstream license or project |
| --- | --- | --- |
| React, React DOM, React Router | MIT | [React](https://github.com/facebook/react/blob/main/LICENSE), [React Router](https://github.com/remix-run/react-router/blob/main/LICENSE.md) |
| Lucide React icons | ISC | [Lucide](https://github.com/lucide-icons/lucide/blob/main/LICENSE) |
| MapLibre GL JS | BSD-3-Clause | [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js/blob/main/LICENSE.txt) |
| Recharts | MIT | [Recharts](https://github.com/recharts/recharts/blob/main/LICENSE) |
| NestJS packages and TypeORM | MIT | [NestJS](https://github.com/nestjs/nest/blob/master/LICENSE), [TypeORM](https://github.com/typeorm/typeorm/blob/master/LICENSE) |
| node-postgres (`pg`) | MIT | [node-postgres](https://github.com/brianc/node-postgres/blob/master/LICENSE) |
| argon2, class-transformer, class-validator, cookie-parser, Helmet, Nodemailer | MIT / MIT-0 as marked in npm metadata | See each package's installed license notice; Nodemailer uses MIT-0. |
| dotenv | BSD-2-Clause | [dotenv](https://github.com/motdotla/dotenv/blob/master/LICENSE) |
| reflect-metadata, RxJS | Apache-2.0 | [reflect-metadata](https://github.com/rbuckton/reflect-metadata/blob/main/LICENSE.txt), [RxJS](https://github.com/ReactiveX/rxjs/blob/master/LICENSE.txt) |
| Sharp | Apache-2.0 | [Sharp](https://github.com/lovell/sharp/blob/main/LICENSE) |
| Vite | MIT | [Vite](https://github.com/vitejs/vite/blob/main/LICENSE) |
| Playwright test runner | Apache-2.0 | [Playwright](https://github.com/microsoft/playwright/blob/main/LICENSE) |

## AI software and model weights

| Component | License | Notes |
| --- | --- | --- |
| Sentence Transformers | Apache-2.0 | Python package; see [upstream](https://github.com/UKPLab/sentence-transformers/blob/master/LICENSE). |
| `sentence-transformers/all-MiniLM-L6-v2` | Apache-2.0 | Downloaded model weights are not checked into this repository. See [model card and license](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2). |
| FastAPI | MIT | [FastAPI](https://github.com/fastapi/fastapi/blob/master/LICENSE). |
| Uvicorn | BSD-3-Clause | [Uvicorn](https://github.com/encode/uvicorn/blob/master/LICENSE.md). |
| Pydantic | MIT | Request validation; see [Pydantic](https://github.com/pydantic/pydantic/blob/main/LICENSE). |
| `python-multipart` | Apache-2.0 | Form/file upload parsing; see [upstream](https://github.com/Kludex/python-multipart/blob/master/LICENSE.txt). |
| OpenCV Python headless | Apache-2.0 | Image quality and similarity processing; see [OpenCV](https://github.com/opencv/opencv/blob/4.x/LICENSE). |
| NumPy | BSD-3-Clause | See [NumPy](https://github.com/numpy/numpy/blob/main/LICENSE.txt). |
| Pillow | HPND | Image handling; see [Pillow](https://github.com/python-pillow/Pillow/blob/main/LICENSE). |
| PyTorch | BSD-3-Clause | CPU build is declared in `requirements.txt`; upstream includes additional notices. See [PyTorch](https://github.com/pytorch/pytorch/blob/main/LICENSE). |
| faster-whisper | MIT | Optional local speech transcription; see [upstream](https://github.com/SYSTRAN/faster-whisper/blob/master/LICENSE). |
| CTranslate2 | MIT | Runtime used by faster-whisper; see [upstream](https://github.com/OpenNMT/CTranslate2/blob/master/LICENSE). |
| PyAV (`av`) | BSD-3-Clause source | The installed binary wheel also depends on FFmpeg components with separate licensing/notice terms. Review the exact wheel/build notices before redistributing it; see the [upstream licensing discussion](https://github.com/PyAV-Org/PyAV/issues/2270). |
| `Systran/faster-whisper-tiny` | MIT | Optional converted multilingual Whisper tiny weights stored in the Docker model volume, not in Git. See [model card](https://huggingface.co/Systran/faster-whisper-tiny). |

## Runtime data and service images

- CivicSignal uses the OpenFreeMap Liberty style by default for map rendering. MapLibre is the client library; the external tile/style host has separate service terms and availability requirements. It is not bundled locally.
- The map uses OpenStreetMap-derived data. OpenStreetMap data is licensed under the Open Database License (ODbL), and map views must retain proper attribution. See the [OpenStreetMap copyright and attribution guide](https://www.openstreetmap.org/copyright/attribution-guide).
- Compose uses PostgreSQL (PostgreSQL License), PostGIS (GPLv2), Nginx (BSD-2-Clause) and Mailpit (MIT) images. See [PostgreSQL](https://www.postgresql.org/about/licence/), [PostGIS license FAQ](https://postgis.net/documentation/faq/gpl-license/), [Nginx](https://nginx.org/LICENSE) and [Mailpit](https://github.com/axllent/mailpit/blob/develop/LICENSE). Review the selected image's system-package notices when redistributing or hosting it.

## Model and map behavior

Models download to local cache/volume directories at runtime; the repository excludes those directories. The application makes no claim that a model license establishes accuracy or operational suitability. Public map tiles require network access and may have independent usage limits or terms. Recheck upstream license files and service terms before public or commercial deployment.
