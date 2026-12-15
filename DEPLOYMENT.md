# Hosting Valence Online for Free (Render + Secret Management Guide)

This guide explains how to put **Valence** live on the internet for **$0/month** (no credit card required) using **Render's Free Web Service**, and how to keep your API keys and passwords 100% private.

---

## How Secrets Stay Safe (In Simple Words)

Think of your project like a bank vault:
1. **Your code goes on GitHub** — anyone with access to your repository can read it, so **never put real API keys or passwords inside your code files**.
2. Your `.gitignore` file automatically blocks `.env` files from ever being uploaded to GitHub.
3. **Render's Environment Variables** panel acts like a locked safe inside Render's server. You paste your secrets there once. When Valence starts up, Render injects them directly into the server's private memory so **visitors and browsers never see them**.
4. **What about `firebase-applet-config.json`?** Firebase browser config values are safe to keep in your repo—they only identify *which* Firebase project to connect to (like a street address). Your actual data is locked by **Firebase Authentication** and **Firestore Security Rules**.

---

## Step 1: Prepare Your Two Free Credentials

Before deploying, grab these two free credentials and keep them ready in a notepad (never commit them to Git):

### A. Free Google Gemini API Key
1. Go to [Google Gemini API Keys](https://aistudio.google.com/apikey).
2. Click **Create API key** and copy it.

### B. Free 16-Letter Gmail App Password (for 6-Digit Email OTPs)
Do **not** use your regular Gmail login password. Create an App Password instead:
1. Open [Google Account Security](https://myaccount.google.com/security).
2. Make sure **2-Step Verification** is turned **ON**.
3. Search for **App passwords** in the top search bar of your Google Account.
4. Type `Valence Hosting` as the app name and click **Create**.
5. Copy the **16-letter password** Google shows you (remove spaces if needed).

---

## Step 2: Push Your Project to GitHub

1. Export or push this project to a GitHub repository (public or private—both work with Render Free Tier).
2. Double-check on GitHub that there is **no `.env` file** inside your repository (only `.env.example`, which contains dummy placeholders).

---

## Step 3: Deploy Free on Render (One-Click Blueprint)

Because this project includes `render.yaml`, Render configures everything automatically:

1. Create a free account at [render.com](https://render.com) and sign in with GitHub (no credit card needed).
2. Click **New +** (top right) → select **Blueprint**.
3. Choose your **Valence** GitHub repository and click **Connect**.
4. Give your Blueprint a name (for example, `valence-live`).
5. Render will automatically ask you for the private secrets marked in `render.yaml`. Fill in:
   - `GEMINI_API_KEY` → Paste your Google Gemini API key.
   - `SMTP_USER` → Your Gmail address (e.g., `yourname@gmail.com`).
   - `SMTP_PASS` → The 16-letter Gmail App Password from Step 1B.
   - `SMTP_FROM` → `Valence Security <yourname@gmail.com>`
   *(Notice that `SMTP_HOST`, `SMTP_PORT`, `NODE_ENV`, `NODE_VERSION`, `OTP_SECRET`, and `SESSION_SIGNING_SECRET` are already configured or auto-generated for you!)*
6. Click **Apply** and wait ~2–3 minutes for Render to build and start Valence.
7. Once it says **Live**, copy your free HTTPS URL at the top of the Render page — for example:
   `https://valence-assurance.onrender.com`

---

## Step 4: Authorize Your Live URL in Firebase (Required for Google Sign-In!)

Firebase blocks Google Sign-In popups on unknown websites by default to protect your users. Add your new Render address once:

1. Open the [Firebase Console](https://console.firebase.google.com) and select your Valence Firebase project.
2. In the left menu, go to **Build → Authentication → Settings → Authorized domains**.
3. Click **Add domain**.
4. Paste **only the hostname** of your Render app (without `https://` or trailing `/`), for example:
   `valence-assurance.onrender.com`
5. Click **Add**.

---

## Step 5: Quick Live Verification Checklist

Visit your live `https://...onrender.com` URL and verify:
- [ ] **Health Check**: Open `https://your-app.onrender.com/api/health` — it should return `{"status":"ok","aiEngineReady":true,...}`.
- [ ] **Google Sign-In**: Click Sign In with Google and confirm the workspace loads cleanly.
- [ ] **Email OTP**: Test sending a verification code and confirm the email arrives in your inbox.
- [ ] **AI Evaluation**: Run an evaluation or generate test cases to confirm Gemini is responding.

---

## Good to Know About Render's Free Tier

- **Auto-Sleep After 15 Minutes**: If nobody visits your site for 15 minutes, Render pauses the free server to save resources. The next visitor wakes it up automatically in ~20–40 seconds. Valence automatically retries requests and rebinds active sessions so nothing breaks.
- **Updating Your Live Site**: Whenever you push new changes to your GitHub repository, Render automatically rebuilds and redeploys Valence with zero manual work.
- **Updating a Secret Later**: Go to **Render Dashboard → Your Service → Environment**, edit any key, and click **Save Changes** — Render restarts securely with the new value.
