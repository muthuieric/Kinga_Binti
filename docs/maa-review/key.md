# Key to the Maa review sheet

For the project team. Do not give this page to the reviewer before they have finished.

| Sentence | Version A | Version B |
|---|---|---|
| 1 | PyTorch | CTranslate2 |
| 2 | CTranslate2 | PyTorch |
| 3 | CTranslate2 | PyTorch |
| 4 | PyTorch | CTranslate2 |
| 5 | CTranslate2 | PyTorch |
| 6 | PyTorch | CTranslate2 |

PyTorch is the translator the app uses now. CTranslate2 (INT8) is the faster one, switched on with
`TRANSLATION_ENGINE=ctranslate2` in `.env`. Both ran on 25 December 2026 with `TRANSLATION_MAA_START=unk`
and one beam. Six sentences can show a clear problem, but not a small difference in quality.

If neither version can be used for most sentences, do not choose by speed: Maa translations should then
not be shown to anyone but a Maa speaker who corrects them.
