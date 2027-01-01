# Local Audio

Open **Settings → Model providers → Local Audio** to enable or disable the provider and select **Ambient Music** as the music default. It is enabled on a fresh configuration and runs in the local Node.js process without credentials, network access or a Python runtime. Its offline generator uses the five original composition presets from [open-music](https://github.com/jdsalasca/open-music), including their arrangement, music theory and synthesis modules. The pinned source revision and MIT license are included with the application.

Ambient Music (`ambient-music`) generates an instrumental arrangement from one of five composition presets. Select a preset and requested duration in Generation settings. Presets use their own tempo, arrangement, instrumentation and section development. Output duration is fitted to complete musical bars, so it can differ slightly from the requested duration. The required description is stored with the asset. The same structured settings produce the same audio.

| Parameter | Values | Default |
| --- | --- | --- |
| `composition_mode` | `preset` or `custom` | `preset` |
| `style` | Choose a preset below when using `preset` | `galactic` |
| `duration` | 5–120 seconds | 30 |

For `custom`, send a bounded composition object. It supports a tempo, chord events, optional melody events, and a limited set of built-in instruments. The adapter validates the object before starting the offline worker.

```json
{
  "composition_mode": "custom",
  "duration": 30,
  "composition": {
    "tempo": 96,
    "chords": [
      { "notes": ["C4", "E4", "G4", "B4"], "beats": 4 },
      { "notes": ["G3", "B3", "D4", "G4"], "beats": 4 },
      { "notes": ["A3", "C4", "E4", "G4"], "beats": 4 },
      { "notes": ["F3", "A3", "C4", "E4"], "beats": 4 }
    ],
    "melody": [
      { "note": "E5", "beats": 1, "velocity": 0.65 },
      { "note": "G5", "beats": 1, "velocity": 0.55 },
      { "note": "A5", "beats": 2, "velocity": 0.6 }
    ],
    "instruments": [
      { "name": "electric-piano", "gain": 0.55 },
      { "name": "soft-pad", "gain": 0.25 },
      { "name": "light-percussion", "gain": 0.15 }
    ],
    "seed": 7
  }
}
```

Allowed instrument names are `electric-piano`, `soft-pad`, `pluck`, `flute` and `light-percussion`. Tempo is limited to 50–160 BPM, chord events to 32, and melody events to 256. This interface is deliberately bounded and does not execute model-generated code.

| Composition field | Meaning | Valid values |
| --- | --- | --- |
| `tempo` | Playback speed in beats per minute | 50–160 |
| `chords` | Ordered chord events. Notes in one event play together. | 1–32 events, each with 1–8 note names or MIDI numbers |
| `chords[].beats` | Duration of that chord event | Greater than 0 and at most 16 beats. Defaults to 4 when omitted. |
| `melody` | Optional ordered single-note events | Up to 256 events |
| `melody[].beats` | Duration of that melody note | Greater than 0 and at most 4 beats. Defaults to 1 when omitted. |
| `melody[].velocity` | Relative loudness of that note | 0–1. Defaults to 0.75 when omitted. |
| `instruments` | Instruments included in the arrangement | 1–5 entries using the allowed names above |
| `instruments[].gain` | Relative level of that instrument | 0–1. Defaults to 0.4 when omitted. |
| `seed` | Controls repeatable synthesis variation | Non-negative integer |

Notes can use names such as `C4` or integer MIDI note numbers from 0 to 127. For example, the four notes in `{"notes":["C4","E4","G4","B4"]}` form one chord event, and `"beats":4` holds that chord for four beats.

| Preset ID | Intended use | Default BPM |
| --- | --- | ---: |
| `galactic` | Space disco with a gradual groove and drop | 108 |
| `dark-fantasy` | Cinematic orchestra with a dramatic climax | 72 |
| `bound-soul` | Chopped-soul and gospel-tinged hip-hop | 94 |
| `symphony` | Classical orchestral development with tempo changes | 60–132 |
| `soviet-march` | Concert march for brass and percussion | 104 |

Use `openmotion_media_use` with `action: "models"`, `provider: "local-audio"` and `capability: "music"` to discover the built-in model and parameter schema. For project-owned output, pass the following arguments with an actual project ID and a stable request ID:

```json
{
  "action": "generate",
  "provider": "local-audio",
  "model": "ambient-music",
  "projectId": "PROJECT_ID",
  "requestId": "title-sequence-music",
  "modality": "audio",
  "capability": "music",
  "mode": "text-to-audio",
  "prompt": "Instrumental backing for the title sequence",
  "parameters": { "style": "galactic", "duration": 18 }
}
```

Poll `status` with the project and original job ID, or use `cancel` to stop a queued or running job. Completed jobs save a 44.1 kHz, 16-bit stereo PCM WAV to the project and the workspace Assets library. Rendering runs in a dedicated Node.js worker thread so cancellation remains responsive. For a library-only job, call `openmotion_assets_use` with `action: "generate"` and `model: "local-audio:ambient-music"`, omitting `provider` and `projectId`. Use the returned job ID to track the result. If `savePending` is set, use `retry_save` to save the retained output.

Local Audio currently offers instrumental music. Use the separate Speech capability to select a provider and model for narration.
