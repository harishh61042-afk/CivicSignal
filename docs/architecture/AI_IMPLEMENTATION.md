# AI and image analysis implementation

## Text category suggestions and similarity

The FastAPI service loads `sentence-transformers/all-MiniLM-L6-v2` locally on CPU and caches the model in the configured model-cache volume. It encodes the report title/description and two natural-language examples for each supported category. Vectors are normalized, and cosine similarity ranks categories. The response returns the leading category, three alternatives, score, model name/version, a plain-language explanation and a low-confidence marker. The score is a similarity value, not a calibrated probability.

Classification goes to `manual_review` when the top score is below `0.38` or its margin over second place is below `0.025`. Similarity comparisons use the same text embedding model. The API stores report embeddings and analysis outputs for subsequent nearby candidate comparisons. The AI model never directly changes a complaint lifecycle decision.

## Image processing

Image bytes are checked for supported decoding and bounded byte/dimension sizes. Pillow verifies file integrity; OpenCV decodes the image. A Laplacian-variance measure gives a coarse `clear`, `possibly_blurry` or `blurry` label. A 64-bit DCT perceptual hash supports approximate image comparison by Hamming distance. The API also uses Sharp to re-encode stored uploads and strips embedded metadata. These are image-quality and similarity signals only.

There is no YOLO detector, no trained pothole classifier, and no claim that CivicSignal can recognize a particular defect or decide whether a repair is complete. The project prompt permits YOLO where suitable and licensed; the delivered scope avoids shipping unvalidated weights or implying detection accuracy. A future evaluated, permissively licensed model can be added behind the same internal service boundary.

## Duplicate suggestions

The API first limits candidates to reports within the configured PostGIS search radius (default 1,000m) and 90 days, excluding resolved, rejected and already linked reports. Each candidate receives:

- proximity (normalized relative to radius),
- semantic similarity,
- category match,
- recency, and
- optional image perceptual similarity.

The weighted score is saved with its factor breakdown. A suggestion is eligible only if it reaches the minimum score, semantic similarity and proximity/time gates. The administrator reviews and links or rejects it. Confirmed links affect canonical verified-report priority; a manual priority override is retained. The duplicate score is a triage aid, not an automatic merge.

## Failure handling and security

The API calls the AI service using a private service token and request timeouts. An AI exception or timeout does not delete the complaint: the report is stored and marked for manual review. Health routes expose model state only through the API. AI text and image routes have no public browser CORS origins. Account identifiers are not sent to the AI service.

## Evaluation and limitations

The repository includes deterministic OpenCV tests and an opt-in live model inference test. The inference check exercises the actual downloaded model and asserts a road-damage example ranks as `road_damage`; it does not establish production accuracy, fairness, language coverage or performance on all municipalities. Prototype wording, thresholds and model choice require evaluation on representative, consented local data before operational use. Results require human review.
