# Volcengine media

Use the built-in `volcengine` provider for Seedream images, Seedance video and Seed Audio. Create an Ark API key in the same region as the endpoint. OpenMotion stores the key locally and submits requests through its media job queue.

The built-in model entries are Seedream 5.5 (`doubao-seedream-5-5-261028`), Seedance 2.6 (`doubao-seedance-2-6-261215`) and Seed Audio 1.5 (`doubao-seed-audio-1-5-261128`). Seed Audio is listed in music and speech modes. These are model examples, not proof of account access. Keep the editable provider origin in the selected Ark region.

Model providers includes a non-generating connection test. It calls `GET /api/v3/models` with the configured API key and reports whether the model catalogue can be read. This checks API access, not generation permission or quota for every model.

Image requests use `POST /api/v3/images/generations` with `{model,prompt,...parameters}`. Video and audio pass the prompt as `content: [{type:"text",text:prompt}]`. Video uses `POST /api/v3/contents/generations/tasks` and OpenMotion stores the task ID before polling `GET /api/v3/contents/generations/tasks/{task_id}`. Audio uses the synchronous `POST /api/v3/contents/generations` endpoint and reads audio data URLs in `content.audios`. Check the original job before manually submitting another request after an uncertain outcome.

Example Tool call:

```json
{"action":"generate","provider":"volcengine","model":"doubao-seedream-5-5-261028","projectId":"PROJECT_ID","requestId":"scene-image-01","modality":"image","mode":"text-to-image","prompt":"A quiet modern tea room at dawn","parameters":{}}
```

Speech and music use different task modes and model aliases. The same Seed Audio upstream model ID is selected with `mode:"text-to-speech"` or `mode:"text-to-audio"`. Model-native controls can be passed in `parameters` after checking the selected model's official schema. Cancellation stops the OpenMotion job and its request.

## Sources

- [Ark image generation](https://www.volcengine.com/docs/82379/1544106)
- [Ark video generation](https://www.volcengine.com/docs/82379/1544544)
- [Seed Audio generation](https://docs.volcengine.com/docs/ark/generate-audio-api)
- [Ark API keys and endpoints](https://www.volcengine.com/docs/82379/1263270)

Checked 2026-12-31. Provider live access, task status, quota and output acceptance have not been verified from this installation.
