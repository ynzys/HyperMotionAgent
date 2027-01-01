# HyperMotionAgent Development Goals and Plan

Status: planning baseline. This document records the intended product boundary and staged work. It does not claim that planned integrations or acceptance checks are already implemented.

## 1. Product goal

Develop HyperMotionAgent as a video-production Agent that is registered with HyperAgent through HyperAgent's supported Agent registration mechanism and can be selected or delegated to for video work. HyperAgent's Agent development requirements govern the Agent's structure, registration, lifecycle, and integration. Use the current OpenMotion checkout as the starting codebase and preserve the useful parts of its production workflow, editable-project model, and tool interfaces while adapting the product and integrations for HyperAgent users.

The product goal has two connected parts. Extend OpenMotion with domestic cloud media-model support and local narration and music generation, using its existing product and capability architecture. Then adapt and package OpenMotion as a focused video-production Agent that is convenient to install, register, select, and delegate to in HyperAgent. Reuse OpenMotion's production workflow, MCP capabilities, editable-project model, and Studio handoff while adapting the Agent-facing interface and packaging to HyperAgent's requirements.

HyperMotionAgent is the Agent being developed for registration in HyperAgent. HyperAgent remains the host and owns its registration mechanism and general Agent runtime.

## 2. User-facing outcomes

1. A user can install and register HyperMotionAgent through HyperAgent's supported Agent registration flow, then select or delegate video-production work to it.
2. The Agent can create and manage editable video projects using the OpenMotion production capabilities exposed by MCP.
3. Users can configure and call the selected domestic cloud media models through OpenMotion's shared media-generation path.
4. Users can generate narration and music locally through OpenMotion capabilities, with explicit voice choices and no chat-model request required for local generation.
5. The registered Agent can use these capabilities in a video workflow and return the editable project to OpenMotion Studio.
6. Installation, runtime dependencies, project files, credentials, and provider settings have clear ownership and storage boundaries.

## 3. Scope and boundaries

### In scope

- Review OpenMotion's existing production workflow, public MCP capabilities, editor handoff, media integrations, and installation architecture against HyperAgent's Agent development and registration requirements.
- Add the selected domestic cloud media models to OpenMotion's existing media-provider architecture after verifying exact model IDs, account access, and API support.
- Integrate local narration and music generation into OpenMotion through shared services, after auditing implementation sources, licenses, dependencies, platform assumptions, and runtime behavior.
- Expose local audio operations through the public capability contract and make them usable from the Agent workflow.
- Adapt the Agent-facing workflow and tool orchestration to make the existing OpenMotion capabilities convenient and reliable to invoke from HyperAgent.
- Package and install the Agent according to HyperAgent's supported registration mechanism while preserving OpenMotion's existing project and data boundaries.
- Add or adapt user-facing configuration only where required for registration, runtime readiness, or the existing OpenMotion capabilities.
- Verify installation, registration, delegated task execution, editable-project handoff, preview, export, and failure behavior.

### Out of scope for the first functional milestone

- A new library of advanced animation templates or a broad prompt-template system.
- Rebuilding HyperAgent's Agent runtime, registration mechanism, or general-purpose MCP machinery.
- Claiming that a provider model is available before account access, API support, and an end-to-end request have been verified.

## 4. Architecture principles

- Keep HyperMotionAgent separately versioned and installable.
- Reuse OpenMotion's established production and editable-project capabilities where they fit. Adapt them through maintained interfaces rather than creating a second video-project execution path.
- Implement one business operation per capability. The MCP adapter and any configuration or product UI must call the same service and persist to the same data model.
- Keep credentials outside source control and keep provider secrets behind the existing credential boundary.
- Separate provider setup from chat-model selection. Media-generation credentials and models must not be represented as the default chat Agent.
- Keep the production workflow and Skills concise. A Skill explains creative and production decisions; tool schemas and services enforce input validation and execution constraints.
- Preserve original OpenMotion licenses, notices, and provenance. Record the fork/product identity decision before public distribution.

## 5. Staged development plan

### Stage 0: Baseline, HyperAgent requirements, and OpenMotion capability map

- Record the current checkout revision, worktree changes, existing OpenMotion capabilities, MCP contract, provider architecture, and install flow.
- Collect HyperAgent's current Agent development, registration, packaging, lifecycle, and invocation requirements from its authoritative documentation.
- Map OpenMotion's existing workflow, Skills, MCP contract, project handoff, media integrations, and install/runtime requirements to those HyperAgent requirements. Record gaps and the smallest required adaptations.
- Identify the four intended Volcano Engine media models and confirm their current API/account requirements before implementation.
- Locate the local narration and music implementations intended for integration. Record source files, voice presets, credentials/configuration, dependencies, licenses, platform assumptions, runtime needs, output formats, and behavior that requires verification.
- Identify which files are OpenMotion-derived and which changes are specific to HyperMotionAgent, then define how future upstream updates will be tracked.
- Audit dependencies, licenses, and runtime components for both OpenMotion media additions and the HyperAgent Agent package.

**Exit criteria:** a HyperAgent requirements checklist, an OpenMotion capability-to-Agent mapping, a file-level migration/adaptation map, a dependency/license inventory, verified model/API research, and an agreed product identity and versioning boundary.

### Stage 1: HyperAgent registration and minimal production path

- Confirm that a clean HyperAgent installation can register HyperMotionAgent through the supported mechanism, expose it as a selectable/delegatable Agent, and let it call the required production capabilities.
- Retain the smallest complete workflow that creates an editable project, previews it in the editor, and exports a video.
- Confirm project and generated-asset directories, ownership, and cleanup behavior.
- Add a smoke test for the connection and one minimal end-to-end project task.

**Exit criteria:** installation and Agent registration work without manual source edits, and one editable project can be previewed and exported.

### Stage 2: Volcano Engine media-model integration

- Confirm the intended four Volcano Engine model IDs with current provider documentation and an account that can call them.
- Map each model to the correct media capability, request schema, constraints, asynchronous job behavior, and result format.
- Add provider configuration and model selection to OpenMotion's existing media-provider interface, separate from chat-model configuration.
- Implement credential validation, request errors, job status, cancellation where supported, and output persistence through shared services.
- Verify each model independently with an authorized account and document API checks separately from human quality review.

**Exit criteria:** each selected model has a successful real-account request or a precise provider-side blocker, and the model is never presented as supported solely because it appears in a list.

### Stage 3: Local narration and music

- Integrate the intended local TTS and music-generation implementations into OpenMotion after the Stage 0 source and license audit.
- Verify Windows runtime size, first-run setup, offline behavior, output formats, timing, and cleanup. Identify and verify the macOS TTS backend, available voices, installation path, license, and network requirements.
- Provide explicit Chinese and English presets for calm male, bright male, soft female, and bright female voices after confirming platform availability.
- Make music duration fit the project and apply controlled fade-in and fade-out.
- Expose narration and music as public callable capabilities backed by the same services used by the product workflow. Local generation must not require a chat-model request.
- Provide settings for durable defaults without making one-off media from the settings screen. A configured remote audio provider may remain an explicit alternative.

**Exit criteria:** each supported platform generates narration and music through the same capabilities used by the Agent. Timing and fade checks pass, and voice availability and quality pass human listening review.

### Stage 4: Agent workflow, registration, and configuration

- Implement the HyperAgent registration and lifecycle path using its current Agent requirements.
- Define and verify the workflow from request understanding through production planning, media generation, editable project composition, preview, evidence-based revision, project handoff, and requested export.
- Keep creative decisions and project state in the editable project. Use the shared OpenMotion services for domestic models, local audio, editing, preview, and export.
- Add or refine configuration for provider credentials/models, local voice and audio defaults, and runtime readiness through existing product ownership boundaries.
- Verify delegated tasks, direct public capability calls, and product settings against the same persisted configuration and operations.

**Exit criteria:** HyperMotionAgent registers and can complete representative delegated video tasks using the new and existing OpenMotion capabilities, with clear failures and verifiable editable-project handoff.

### Stage 5: Release readiness

- Run deterministic tests, type checks, packaging checks, and installation checks for supported platforms.
- Verify dependency installation, updates, component storage, and recovery after interrupted installation.
- Test registration failures, missing credentials, unavailable runtime, cancellation, invalid media, and export failures.
- Separate automated technical checks from real-provider acceptance and human review of the resulting video.
- Document setup, supported OpenMotion capabilities, platform differences, data paths, limitations, and recovery steps.
- Publish or distribute only after the exact release artifact and target-platform checks are accepted.

## 6. Acceptance matrix

| Area | Required evidence |
| --- | --- |
| HyperAgent integration | A clean install registers HyperMotionAgent through the supported Agent mechanism, makes it available for selection/delegation, and verifies its required production capability calls. |
| Project workflow | A generated project opens in the editor, remains editable, previews, and exports successfully. |
| Volcano Engine | Four exact model IDs are verified against current provider documentation and tested with an authorized account. |
| Local narration | Supported platform backends generate the requested language and selected preset without a chat-model request. |
| Local music | Music duration matches the timeline, fade-in and fade-out avoid abrupt boundaries, and generation needs no chat-model request. |
| Capability reuse | Agent workflow calls shared OpenMotion operations and preserves project identity, versions, job state, and output persistence. |
| Configuration | Provider and local-audio defaults persist through their established owners. Secrets are not returned in ordinary responses or committed. |
| Failure behavior | Missing credentials/runtime, API errors, cancellation, and invalid input produce clear actionable errors without silent substitution. |
| Packaging | Required local runtime components install and update predictably on every declared platform. |
| Human acceptance | A reviewer watches and accepts the exported result. Automated checks do not replace this review. |

## 7. Open decisions to resolve during implementation

1. The exact four Volcano Engine model IDs and their capabilities, account requirements, and API constraints.
2. The Windows local audio implementation and the macOS TTS backend, voice inventory, license terms, and offline behavior.
3. Whether local runtimes and packages are bundled, installed as managed components, or delegated to a user-provided runtime.
4. The exact HyperAgent registration and Agent lifecycle requirements, including supported platforms and package format.
5. The user-data and project-root conventions for HyperMotionAgent, including whether current OpenMotion paths are retained or migrated.
6. Public product/repository identity, upstream sync policy, and release ownership.
7. Whether configuration belongs in the existing Studio interface, a dedicated HyperMotion page, or both. Decide after mapping current settings and HyperAgent's interaction model.

## 8. Migration and preservation rules

- Treat HyperAgent as the host and follow its supported Agent registration and lifecycle contracts. Do not recreate or modify unrelated host Agents as part of this project.
- Preserve OpenMotion's existing project, credential, provider, and runtime ownership boundaries when packaging or adapting capabilities.
- Implement domestic media models and local audio through OpenMotion's shared service and public capability architecture, keeping product UI and Agent calls on the same operations and persisted settings.
- Do not delete historical HyperAgent project data or unrelated user settings as part of installation or cleanup.
- Do not merge or publish a release without a separate explicit instruction.

## 9. Current state

- This checkout contains the OpenMotion project at the intended HyperMotionAgent workspace path. The plan defines HyperMotionAgent as an Agent registered with HyperAgent; it does not claim registration or HyperMotion-specific integrations are already complete.
- Domestic model integration, local audio, Agent registration, configuration UI, and HyperAgent installation have not been accepted by this plan alone. They require the stage-specific evidence above.
