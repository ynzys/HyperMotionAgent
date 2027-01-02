# Microsoft Edge TTS

Microsoft Edge TTS exposes one speech model through the public media-generation workflow. It uses the online Microsoft Edge Read Aloud speech service through the MIT-licensed `node-edge-tts` Node.js client. The client runs locally, but audio synthesis runs remotely. No API key, account connection, or configurable API origin is used. Entered speech text is sent to the service.

The built-in model is `edge-tts:edge-speech`. It accepts text-to-speech requests and returns MP3 audio. Studio presents the supported Chinese voices first, followed by the supported English voices. The default is `zh-CN-XiaoxiaoNeural`. Generation parameters accept `voice`, `rate` (0.5–1.5, where 1 is the default rate), and `pitch` (-50 to 50 Hz relative to the default pitch). The supported voice choices are declared in `shared/generation-options.ts` and validated before generation.

Use the standard `openmotion_media_use` Tool. Inspect providers, select the `edge-tts` provider reference, then query models with `capability` set to `speech`. Submit `modality: "audio"`, `capability: "speech"`, `mode: "text-to-speech"`, the model ID `edge-tts:edge-speech`, a project ID, a stable request ID, and the text in `prompt`. Put the voice and optional rate/pitch in `parameters`. Poll the original local job until it completes or fails. OpenMotion stores completed output as a normal audio asset. It does not place the result on the timeline.

Example Tool arguments:

```json
{
  "action": "generate",
  "projectId": "project-id",
  "requestId": "narration-scene-01-v1",
  "provider": "edge-tts",
  "model": "edge-tts:edge-speech",
  "modality": "audio",
  "capability": "speech",
  "mode": "text-to-speech",
  "prompt": "新的一年，我们以水入局，持续探索智能技术与行业场景的结合。",
  "parameters": {
    "voice": "zh-CN-XiaoxiaoNeural",
    "rate": 1,
    "pitch": 0
  }
}
```

The `node-edge-tts` library connects to Edge Read Aloud's WebSocket service, chooses the requested voice and MP3 format, streams the returned audio, and closes the connection when the job ends. Local cancellation closes the synthesis stream. The service is undocumented as a public API, so OpenMotion cannot guarantee availability, rate limits, voice inventory or continued no-key access. A failed or interrupted job is not automatically resubmitted.

## Sources and notices

- Client project and usage documentation: [`node-edge-tts`](https://github.com/SchneeHertz/node-edge-tts)
- Published dependency: [`node-edge-tts` on npm](https://www.npmjs.com/package/node-edge-tts)
- Microsoft language and voice names: [Azure Speech language and voice support](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support)

`node-edge-tts` is distributed under the MIT License. Its bundled `LICENSE` file is retained in the installed dependency. Microsoft Edge Read Aloud service terms and access are controlled by Microsoft.
