# DM Bench

## Inspirations for orchestration/interface layer

* T3code ([https://t3.codes/](https://t3.codes/))
* Orca ([https://orca.dev/](https://orca.dev/))

## Inspirations for User Interface

* Claude Code for Desktop
* ChatGPT Codex for Desktop

## Vision

One app or multiple apps depending on the device used (e.x. if needed to pull off multiplatform, one app per platform would be fine but it needs to be at maximum one app per platform), with a beautiful graphical user interface that basically is one single unified user interface layer for Claude code, OpenAI's Codex, Google's antigravity, Pi Coding Agent, github copilot and other CLIs.

Being a beautiful user interface, the stuff that the CLIs display, DM Bench should display really nicely rendered in however the user interface will look like.

### How it works

Like in the coding agent desktop app such as claude Code and ChatGPT Desktop, I have available a sidebar on the left in which I can create new projects, open projects, create chat sessions in the projects, and basically each project and each chat session is a project or chat session that is fully available to, may it be the Claude Code, the ChatGPT Codex, the Google antigravity and so on and so forth, that the app basically uses in the backend.

Inside the chat sessions, I can always switch between AI model and harness at any given time. I can for example kick off a session to do it with Fable 5.2 in claude Code, then I decide for some reason to switch it to GPT 6.2 Astra in the same session or eventually have running in parallel chat sessions in which in one I use Fable and the other I use GPT Astra. Then a third one simultaneously that will use Gemini Neon via Google's Antigravity.

Like in the coding agent CLIs in our app, chat sessions also are always first-class citizens, which allows for AI agents in different chat sessions to communicate with one another throughout those chat sessions.

And as our app renders beautifully what the coding agent clips display, therefore our app also needs to make available all the functionalities of the coding agent clis. May that mean for example that Claude code's ultra code will be available in our app as well. Just as one of those examples.

But this will also mean - well, I don't know if this means that, but I assume this will mean that we will need unified MCP adapters or unified skill adapters or however you would call that, so that when users add MCPs through our app or add skills through our app or agent hooks and so on. So yeah, basically unified adapters for the functionalities. So for example, users only need to add things like MCP skills, hooks, whatever, only once through our app and that those will then be automatically properly - as they should be - applied in claude Code, Codex, Anti-Gravity and so on and so forth. All of those CLIs will support.

And as our app will be a user interface for coding agent CLIs, therefore, of course, Claude Code, Codex, Antigravity and so on will always run on the machine that our app is active on, and therefore the mobile app will basically need to be a client for our desktop app.

And I want to be able to share this app with users, I want this to be open source, I want this to be able to be company ready, so it should have user management, organizational hierarchies, admins, moderators, well not moderators but admins, and other role-based access relevant roles.

Another thing that's really important to me, because I'm missing that from Cloud Code, Codex, Antigravity, in their desktop apps is to have, on the one hand, a code editor available that is equal to the power of the one in VS Code, made it be from Monaco or because of ThinkingMobile, made it be CodeMirror6. Also, I want a proper Git history that matches the functionality of the one in VS Code. However, that history looks like, I want historic diff views like that as well.

Also I want to be able to plug it in with GitHub and GitLab.

Also I imagine the whole system architecture of the app to be modular, plug and play, so everything has proper separation of concerns, so when we change things, deactivate things, add things, delete things, they won't be able to negatively affect other parts of the app and therefore also not the workflows that have been established with the Coding Agent CLIs already.

Plug and play, for example, I want to use for things like adding new UI options or for easier ways of using generative UI.

Generative UI, of course, will also mean that we will need a unified way, may it be a unified adapter, may it be something else, so that GPT in Codex, Claude in Claude Code, Gemini Neon in Antigravity and so on and so forth can use the generative UI in the exact same way without any loss of quality or other issues or any other differences.

One UI-Example I do see, but it isn't generative, that is like a more, let's call it generic, module I'd like to have in our app, would be a proper Kanban board that will be synced to the GitHub or GitLab issue tracker, depending on if the user in the repo and the project he has or is active in with our app will be using GitHub or GitLab. That means tickets the agent, for example, as part of Matt Pocock's workflows creates on GitHub or GitLab, those tickets will then automatically be synced into our Kanban board, or if the user in the Kanban board creates tickets, those will be synced automatically to GitHub/GitLab. Of course, the agent also should be able to fully control this interface as well.

Most of the generative UI I do see as being streamed in the chat, like inside the actual chat, not as like a separate module like the Kanban view, but the tickets and so on. But then again, such a separate view also should be able to be launched inside the chat stream as well. How, I don't know. We will have to figure it out.

Also in regards to views and generative UI, maybe also not only generative UI, but also static UI or more or less static, not static, but semi-deterministic AI that uses classifiers or LLMs as well to decide what should be displayed. But then again, probably in the end, even if there's deterministic guardrails, yeah, true, what I'm describing are deterministic guardrails with generative UI. Because one more thing I'd like is, for example, a today view that shows the current date, that shows the projects that I've been active on last, where I left off. Also then, with where I left off, which projects then basically need me, active agents that are running right now, as in the session threads, that also shows me then, for example, with the sessions that are the chat threads that are active, also shows me which model and coding agent and backend is being used for each of those sessions. But, for example, such a comprehensive today view that will then need AI to decide what will be displayed. But also, I want to be able to modify it via prompting an AI through our app in the coding agent. Doesn't matter if through our app it would be Claude code or codex or antigravity. And I want to be able to manually modify the view as well. So maybe the view may need a manual graphical userface editor, who knows, or a general app may need that. But maybe then for graphical user-facing editors, maybe there's really something out there that we can use as a library, who knows.

Aside from sidebar chats and creating projects inside the sidebar, of course, in general, when I create a project, the folder for the project will also have to be created on the hard drive as it will then live on the hard drive and be used then by any of those coding agents. And when this is then done through the app, it needs to be ensured that Claude Code, Codex, Antigravity and so on, Pi, all of those coding agent CLIs will be able to read the same chat session. So I guess this may need a translation layer or something. So if the JSON-L file for the chat session, for example, Claude Code, is very unique to Claude Code, which I could imagine that when then inside our app, the user switches, for example, to Codex and GPT-Astra, as that will then launch or continue the same chat in Codex and GPT-Astra, then first when this is happening, a translation or however you would call it would need to happen. At least that's what I assume. Maybe AI is already good enough that this is not needed, that basically the raw JSON-L file can just be put to the other coding agent CLI and be like, there you go, eat it.

One more thing I just remembered aside from the code editor on the quality level of VSCode: I also want a really awesome markdown editor.

And the code editor as well as the markdown editor should be able to be part of the diff views that will be part of the whole git process our app will do when the models in the coding agents that are being used through our app will push stuff to GitHub or commit to GitHub or to GitLab.

## Non-goals

Displaying the terminal. I never want to see any terminal through our app. I always want all content that Claude Code, Codex CLI, Antigravity, Pi etc. display normally in terminal, to be beautifully displayed in our app

## DM Bench Subagents

While Claude Code, Codex CLI, Antigravity, Pi (with extensions) offer their “in-house” subagents, I want the coding agents in our app to be able to use the other coding agents and their LLMs as subagents in a solution native to our app.

Example: Claude Fable 5.2 in Claude Code in our app, using Gemini 4 Hydrogen in Antigravity as subagents.

## Platforms

1. macOS
2. Android
3. Linux
4. ios
5. Windows

## First testing devices

* MacBook Air M4
* Google Pixel 6

## First coding agent clis to make work in dm bench

1. Claude Code
2. Antigravity
3. Pi
4. Codex
5. Github copilot

## Telemetry

In the vein of apps like codexbar, I want to be able to track the subscription and API usage for the coding agents and their LLMs that are used through our apps, allowing to see things like

* Weekly usage limits
* 5h usage limits
* Tokens per coding agent
* Tokens per LLM
* Tokens per chat session
* Tokens per project
* And all of that mixed and matched

And all of that displayed beautifully visually

I want this to be active by default but I want users to be able to opt out easily.

## Computer Use & Browser Automation

Seeing that for example Claude has the Claude for Chrome plugin that uses for browser browser automation through Claude Code. OpenAI and Codex should have such a plugin for Chrome as well. I would like to be able that when for example um anti-gravity or Gemini in Antegravity Claude in Claude Code O GPT in Codex um automates my Google Chrome browser or spawns a playwright or something that then um in our app it will display the automated browser so I can see what it's doing. Same for the same for computer use. For example, Claude Code I'm using C UA computer use agent and when I'm using computer use I want our app to share the screen so I can see um what the agent is doing on the computer but I guess um both the screen sharing for browser and for computer maybe screen sharing is the wrong word, but displaying in the app um what's happening on the computer as well as um browser automation, what's happening in the browser, I guess that's more relevant for the mobile app but I want this to be available in all versions of the app.

## Coding Agent Subscriptions, APIs etc.

As our app is using Codex CLI, Claude Code, Antigravity, Pi etc. and doesn’t access subscriptions or API Keys directly in any way, shape or form, I want our app to be able to access whatever the user has connected. For example: If in Antigravity the user works with a Google AI Ultra 200€ subscription, then that’s what he’ll use through our app as well.

## Mobile app version is a remote

The mobile app version of DM Bench is basically a remote. That means, everything that happens on screen on the phone, also needs to happen “on screen” on the app on the macbook (or the host machine to speak more generalized) as well

## DM Bench Plugins/MCPs

As the whole system architecture as stated above in the vision should be plug and play, modular and amazingly separated based on separation of concerns, I will want plugins bespoke tailored to the Workflow with DM Bench as well. Those plugins (doesn’t matter if as regular plugins or MCPs) should be available to users via idk, github or an internal plugin/MCP “store” or something else and easy to install and use without restarting the app.

One such plugin I imagine: A mail bridge, so I can communicate with everything without having to use any app, but sending an email for example to dmbench@danielmulc.com and that then of course being able to be safely restricted so only I as the user paired with the e-mail bench can actually trigger it.

## Future MCP- or API-ability

Even though our app is already a layer on top of Claude Code, Codex, Antigravity, Pi, and so on and so forth, I want to be able for Jachipati Dots, Grogbot, Hermes, OpenClaw, and so on and so forth to control our app without needing to use computer use or shell or whatever in order to do whatever they need to do. So basically it would be then like to imagine it like let's say Grogbot will use our app to through our app then for example have Gemina Neon work on something, just one example. And for that I would like our app to be fully, I don't know what's the right term and what the right solution would be, but I would like to be able to provide our app as an MCP or API then to those bots as well.

## Managing coding agent settings from DM Bench

I want to be able to modify all settings, skills, MCPs etc. inside the coding agents (Claude Code, Codex, Antigravity, Pi etc.) as well.

## One set of permission settings for all coding agents

In the future I want to be able to map our own better looking and better reading settings onto the coding agents. For example: one "YOLO" setting for all coding agents, which maps to each coding agent's equivalent of full permission.

## Importing older sessions

I want to be able to import older sessions that were started outside of DM Bench, for example in the Claude Code terminal, into DM Bench. This is for a future slice.

## Installer

I want DM Bench to have a proper installer, so people can install it without building it from source. Not in the first milestones, this is for the future.

## Reaching DM Bench from other devices

For the mobile app as a remote for the desktop, the connection could go via Tailscale, as Tailscale already runs on my machine.

I also want to be able to access DM Bench on machines that cannot use Tailscale. For example with an invite link that can be sent via the mail bridge. The invite link links the machine I use it on with the host, maybe with a token, maybe with something else. Then I can continue to work in a web app inside the browser. The invite link is a one-time link: as soon as it is clicked, it cannot be clicked again, because the link has expired. Other security measures like that should apply as well.
