# 🧠 Vibecode Editor – AI-Powered Web IDE

![Vibecode Editor Thumbnail](public/vibe-code-editor-thumbnail.svg)

**Vibecode Editor** is a blazing-fast, AI-integrated web IDE built entirely in the browser using **Next.js App Router**, **WebContainers**, **Monaco Editor**, and **local LLMs via Ollama**. It offers real-time code execution, an AI-powered chat assistant, and support for multiple tech stacks — all wrapped in a stunning developer-first UI.

---

## 🚀 Features

- 🔐 **OAuth Login with NextAuth** – Supports Google & GitHub login.
- 🎨 **Modern UI** – Built with TailwindCSS & ShadCN UI.
- 🌗 **Dark/Light Mode** – Seamlessly toggle between themes.
- 🧱 **Project Templates** – Choose from React, Next.js, Express, Hono, Vue, or Angular.
- 🗂️ **Custom File Explorer** – Create, rename, delete, and manage files/folders easily.
- 🖊️ **Enhanced Monaco Editor** – Syntax highlighting, formatting, keybindings, and AI autocomplete.
- 💡 **AI Suggestions with Ollama** – Local models give you code completion on `Ctrl + Space` or double `Enter`. Accept with `Tab`.
- ⚙️ **WebContainers Integration** – Instantly run frontend/backend apps right in the browser.
- 💻 **Terminal with xterm.js** – Fully interactive embedded terminal experience.
- 🤖 **AI Chat Assistant** – Share files with the AI and get help, refactors, or explanations.

---

## 🧱 Tech Stack

| Layer         | Technology                                   |
|---------------|----------------------------------------------|
| Framework     | Next.js 15 (App Router)                      |
| Styling       | TailwindCSS, ShadCN UI                       |
| Language      | TypeScript                                   |
| Auth          | NextAuth (Google + GitHub OAuth)             |
| Editor        | Monaco Editor                                |
| AI Suggestion | Ollama (LLMs running locally via Docker)     |
| Runtime       | WebContainers                                |
| Terminal      | xterm.js                                     |
| Database      | MongoDB (via DATABASE_URL)                   |

---

## 🛠️ Getting Started

### 1. Clone the Repo

```bash
git clone https://github.com/your-username/vibecode-editor.git
cd vibecode-editor
````

### 2. Install Dependencies

```bash
npm install
```

### 3. Set Up Environment Variables

The Prisma CLI reads `.env`, so keep the database URL there. NextAuth also
requires `AUTH_URL` to match the URL you use to open the app; otherwise auth
routes can return an `UntrustedHost` error. Add the values below to `.env.local`
(or `.env`) without replacing your existing `DATABASE_URL`.

```env
AUTH_SECRET=generate_a_random_secret
AUTH_GOOGLE_ID=your_google_client_id
AUTH_GOOGLE_SECRET=your_google_client_secret
AUTH_GITHUB_ID=your_github_client_id
AUTH_GITHUB_SECRET=your_github_client_secret
AUTH_URL=http://localhost:3000
```

For Google, open **Google Cloud Console → APIs & Services → Credentials**,
select the OAuth 2.0 Client ID used by `AUTH_GOOGLE_ID`, and add this exact
value under **Authorized redirect URIs**:

```text
http://localhost:3000/api/auth/callback/google
```

Registering only an authorized JavaScript origin is not enough. The URI must
match the URL in the error exactly (scheme, host, port, and path); for example,
`127.0.0.1` and `localhost` are different. For GitHub, use
`http://localhost:3000/api/auth/callback/github` as the callback URL. At least
one provider must be configured to sign in. Generate `AUTH_SECRET` with a
secure random value; never commit `.env`. For deployment, set `AUTH_URL` to the
public application origin and register that origin's callback URI with each
OAuth provider.

### 4. Sync the MongoDB schema

```bash
npx prisma db push
```

### 5. Start Local Ollama Model (optional)

Make sure [Ollama](https://ollama.com/) and Docker are installed, then run:

```bash
ollama run codellama
```

The default `codellama:latest` model can be slow on CPU. For faster inline
completions, pull a smaller code model and set `OLLAMA_MODEL` in `.env.local`:

```bash
ollama pull qwen2.5-coder:1.5b
```

```env
OLLAMA_MODEL=qwen2.5-coder:1.5b
```

The configured model must be installed in Ollama and support code generation.

### 6. Run the Development Server

```bash
npm run dev
```

Visit `http://localhost:3000` in your browser.

The landing page works without signing in. Dashboard and playground features
require a reachable MongoDB database and a configured OAuth provider.


---

## 🎯 Keyboard Shortcuts

* `Ctrl + Space` or `Double Enter`: Trigger AI suggestions
* `Tab`: Accept AI suggestion
* `/`: Open Command Palette (if implemented)

---



---

## 📄 License

This project is licensed under the [MIT License](LICENSE).

---

## 🙏 Acknowledgements

* [Monaco Editor](https://microsoft.github.io/monaco-editor/)
* [Ollama](https://ollama.com/) – for offline LLMs
* [WebContainers](https://webcontainers.io/)
* [xterm.js](https://xtermjs.org/)
* [NextAuth.js](https://next-auth.js.org/)

```
