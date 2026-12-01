# tabi_vision_ocr

A tiny iOS-only plugin that exposes Apple's Vision `VNRecognizeTextRequest` (revision 3, iOS 16+) over the
method channel `tabi/vision_ocr`. It exists because the ML Kit text-recognition plugin reads only Latin text on iOS.

Methods: `recognize` (JPEG/PNG bytes or raw BGRA pixels) and `supportedLanguages`.
Boxes are normalised 0..1 with a **top-left** origin, relative to the upright (oriented) image.
