# MiniMax media

Use the built-in `minimax-media` provider for MiniMax image generation, H3 video, speech synthesis and music generation. The default API origin is the domestic MiniMax platform at `https://api.minimaxi.com`. Enter `https://api.minimaxi.com/v1` if that is the address shown in your account settings. OpenMotion normalizes the `/v1` suffix and appends each operation's own API path. The API origin remains editable for accounts using the international service at `https://api.minimax.io`. Create a key in the matching MiniMax platform and use the corresponding origin.

The initial model entries are `MiniMax-H3-Image`, `MiniMax-H3`, `speech-2.8-hd` and `music-3.0`. H3 image generation uses `POST /v1/images/generations`; the legacy `image-01` model uses `POST /v1/image_generation`. H3 accepts `size`, `area`, `aspect_ratio`, `n` and `response_format`, then returns image URLs under `data[].url`. H3 video uses `POST /v2/video_generation` and is polled with `GET /v2/query/video_generation/{task_id}`. Speech uses `POST /v1/t2a_v2` and requests MP3 output. Music uses `POST /v1/music_generation` and its task query endpoint. The adapters preserve provider-native fields from `parameters`.

Model providers includes a non-generating connection test. It calls `GET /v1/models` at the configured API origin with Bearer authentication. This checks model-catalogue access, not permission or quota for every media endpoint.

Example speech call:

```json
{"action":"generate","provider":"minimax-media","model":"speech-2.8-hd","projectId":"PROJECT_ID","requestId":"narration-01","modality":"audio","mode":"text-to-speech","prompt":"Welcome to the studio.","parameters":{"voice_id":"English_expressive_narrator"}}
```

MiniMax music API access is restricted for new users according to the provider's current documentation. OpenMotion lists the music model only for accounts that retain access. A failed entitlement check is a provider rejection and does not trigger a second paid request. MiniMax speech voice IDs and video options are provider-specific.

## Sources

- [MiniMax domestic API key page](https://platform.minimaxi.com/user-center/basic-information/interface-key)
- [MiniMax domestic speech API reference](https://platform.minimaxi.com/document/T2A%20V2)
- [MiniMax domestic model-list API reference](https://platform.minimaxi.com/docs/api-reference/models/openai/list-models)
- [MiniMax image generation](https://platform.minimax.io/docs/api-reference/image-generation)
- [MiniMax H3 image generation on the China platform](https://platform.minimax.cn/docs/api-reference/image-generation-h3-generations)
- [MiniMax H3 video generation](https://platform.minimax.io/docs/api-reference/video-generation)
- [MiniMax speech generation](https://platform.minimax.io/docs/api-reference/speech-t2a)
- [MiniMax music generation and access](https://platform.minimax.io/docs/api-reference/music-generation)
- [MiniMax API overview](https://platform.minimax.io/docs/api-reference/api-overview)
- [MiniMax domestic API documentation](https://platform.minimaxi.com/document/ChatCompletion?section=完备版)

Checked 2026-12-30. Regional account access, paid entitlement, quota and output acceptance have not been verified from this installation.
