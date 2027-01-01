# Qwen Cloud media

Use the built-in `qwen` provider for Qwen Cloud. Configure a Qwen Cloud pay-as-you-go API key and the region's API origin in Model providers. The Beijing default is `https://cn-beijing.maas.qwencloudapi.com`. Qwen Cloud's documentation uses `DASHSCOPE_API_KEY` as the environment variable name and documents compatible request conventions such as `X-DashScope-Async`. The settings form accepts the key directly. Qwen Cloud Token Plan keys require a separate endpoint and are not supported by this provider entry. This adapter sends requests to the Qwen Cloud origin and does not configure Alibaba Cloud Model Studio or Bailian.

Built-in examples cover Qwen Image 3.5 (`qwen-image-3.5`), Wan 3.0 Video (`wan3.0-video`), Qwen Audio 3.1 (`qwen-audio-3.1-tts-next`) and speech synthesis (`qwen-audio-3.1-tts-flash`). Availability and account access depend on the Qwen Cloud account and region.

Model providers includes a non-generating connection test. It calls `GET /compatible-mode/v1/models` with the configured API key and reports whether the model catalogue can be read. This checks API access, not generation permission or quota for every model.

Image generation uses the OpenAI-compatible `POST /compatible-mode/v1/images/generations` endpoint with `model`, `prompt` and `response_format: "url"`. Wan video uses `POST /api/v1/services/aigc/video-generation/video-synthesis` with `{model,input:{prompt},parameters}` and `X-DashScope-Async: enable`. OpenMotion polls `GET /api/v1/tasks/{task_id}`. Audio generation uses `POST /api/v1/services/audio/tts/SpeechSynthesizer` with `input.text_prompt` and reads the temporary URL in `output.audio.url`. Speech synthesis uses the same endpoint with `input.text`, `input.voice`, `input.format`, `input.sample_rate` and `X-DashScope-SSE: enable`. OpenMotion assembles `output.audio.data` chunks in order and validates the resulting audio after `output.finish_reason` reaches `stop`. All requests use `Authorization: Bearer <key>`.

Example audio call:

```json
{"action":"generate","provider":"qwen","model":"qwen-audio-3.1-tts-next","projectId":"PROJECT_ID","requestId":"scene-audio-01","modality":"audio","mode":"text-to-audio","prompt":"A gentle instrumental melody with soft piano and strings","parameters":{}}
```

Pass only fields documented for the selected model through `parameters`. The adapter preserves provider task identity for asynchronous video requests and saves validated outputs through the shared Model Gateway.

For a temporary audio link returned with HTTP on the default port, OpenMotion requests the same path and signed query over HTTPS. The download uses the shared public-address and HTTPS redirect checks. Qwen Cloud documents the Audio 3.1 Next model for audio scenes, including speech, ambient sound and sound effects.

## Sources

- [Qwen Cloud API keys](https://docs.qwencloud.com/api-reference/preparation/api-key)
- [Qwen Cloud image generation](https://docs.qwencloud.com/api-reference/image-generation/qwen-text-to-image-openai)
- [Qwen Cloud video generation](https://docs.qwencloud.com/api-reference/video-generation/wan30-video/create-task)
- [Qwen Cloud audio generation](https://docs.qwencloud.com/api-reference/audio-generation)
- [Qwen Cloud audio generation guide](https://docs.qwencloud.com/developer-guides/speech/audio-generation)
- [Qwen Cloud speech synthesis](https://docs.qwencloud.com/api-reference/speech-synthesis/qwen-audio-tts/http-api)

Checked 2026-12-31. Live account access, regional model availability, quota and output acceptance have not been verified from this installation.
