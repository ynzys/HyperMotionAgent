# Google Gemini media

Use the built-in `gemini-media` provider with a Gemini API key from Google AI Studio. The provider uses Google's Gemini API origin and API-key header. Image, video, music and speech use different models through the Interactions API.

Model providers includes a non-generating connection test. It calls `GET /v1beta/models` with the `x-goog-api-key` header and reports whether the Gemini API model catalogue can be read. This checks API key access, not media-generation permission or quota for each listed model.

The initial model entries are `gemini-nano-banana-3`, `gemini-omni-1.2-flash`, `lyria-4` and `gemini-3.8-flash-tts`. Image generation uses the image model directly. Video uses the Omni model with a `video_config` generation request and a video response format that carries the requested duration. Music uses Lyria with an audio response format. Speech uses the TTS model with an audio response format and voice configuration. OpenMotion polls background video/music interactions by their returned ID and imports returned media into the initiating project.

Example image call:

```json
{"action":"generate","provider":"gemini-media","model":"gemini-nano-banana-3","projectId":"PROJECT_ID","requestId":"scene-image-01","modality":"image","mode":"text-to-image","prompt":"A quiet modern tea room at dawn","parameters":{}}
```

Only the provider-native fields documented for the chosen model should be sent in `parameters`. Google API key availability, model availability, region eligibility and usage limits are separate from a saved key. Do not substitute the retired Veo request shape for Gemini Omni video.

## Sources

- [Gemini image generation](https://ai.google.dev/gemini-api/docs/image-generation)
- [Gemini Omni Flash](https://ai.google.dev/gemini-api/docs/gemini-omni-flash)
- [Lyria music generation](https://ai.google.dev/gemini-api/docs/music-generation)
- [Gemini speech generation](https://ai.google.dev/gemini-api/docs/speech-generation)
- [Gemini API interactions](https://ai.google.dev/gemini-api/docs/interactions)

Checked 2026-12-30. Live key access, model eligibility, quota and output acceptance have not been verified from this installation.
