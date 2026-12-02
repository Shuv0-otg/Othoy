<div align="center">

# Othoy (অথৈ)

**Admission-test Bangla, practised.**
Flashcards and mini tests across thirteen subjects, with secure accounts that sync your progress to any device and share your Lexica account.

![Questions](https://img.shields.io/badge/questions-1%2C619-7c2f45?style=flat-square)
![Subjects](https://img.shields.io/badge/subjects-13-7c2f45?style=flat-square)
![Frontend](https://img.shields.io/badge/frontend-vanilla%20JS-f7df1e?style=flat-square&logo=javascript&logoColor=black)
![Backend](https://img.shields.io/badge/backend-Google%20Apps%20Script-4285f4?style=flat-square&logo=google&logoColor=white)
![Hosting](https://img.shields.io/badge/hosting-GitHub%20Pages-181717?style=flat-square&logo=github)
![Dependencies](https://img.shields.io/badge/dependencies-none-success?style=flat-square)

</div>

---

## Overview

Othoy (অথৈ) is a free, fast study app for Bangla university admission tests, built as the Bangla twin of **Lexica**. Every subject has **learn** mode (flashcards), **practice** mode, and timed **mini tests**, with your known words, favourites, and mistakes tracked for you. There is no framework, no build step, and no database server: the site is plain HTML, CSS, and JavaScript, and the account system runs on a free Google Apps Script backed by a Google Sheet.

## Features

- **Thirteen subjects and a mixed test.** 1,619 questions in total. Draw one random test from any combination of topics.
- **Learn, practise, test.** Flashcards, favourites, a "known" list, a mistake bank, custom marking, and random tests of any length.
- **Shared Lexica account.** Sign in with your Lexica account on any device—your profile and both Lexica and Othoy progress sync safely to the same Google Sheet without overwriting each other.
- **Guest mode.** Try everything with no account. Progress stays on the device and can be kept by signing up later.
- **Profile.** Display name, picture, and avatar colour, plus account settings: username, password, and email.
- **Three themes.** Light, Vivid, and Dark, with a built-in hint that suggests a lighter theme on slower devices.
- **Mobile first.** Built for phones, with a bottom navigation bar and safe-area support.

## Architecture

```mermaid
flowchart LR
    B["Browser<br/>HTML · CSS · JS<br/>(GitHub Pages)"] -- "POST JSON" --> A["Google Apps Script<br/>auth + sync API"]
    A --> S[("Google Sheet<br/>Users · Otps · Sessions · Progress")]
    A --> M["Gmail<br/>verification codes"]
```

- **Frontend:** static pages hosted on GitHub Pages. `auth.js` is loaded first on every page—it guards the page, syncs `othoy*` and `lexica*` progress, and shows the profile button.
- **Backend:** shared Google Apps Script web app (`backend/Code.gs` from Lexica). It stores data in a Google Sheet and sends verification codes through Gmail.
- **Cost:** free.

## Project structure

```
.
├── index.html          # Home: subject list and progress
├── login.html          # Log in, sign up, forgot password, guest entry
├── profile.html        # Profile and account settings
├── auth.js             # Page guard, sync engine, password rules
├── favicon.svg         # App icon
├── othoy-mixed.html    # Mixed random test across all 13 subjects
├── othoy-ant.html      # বিপরীতার্থক শব্দ (Antonyms)
├── othoy-brief.html    # এক কথায় প্রকাশ (One-word substitution)
├── othoy-dict.html     # অভিধান / বানান (Dictionary & Spelling)
├── othoy-homo.html     # সমোচ্চারিত ভিন্নার্থক শব্দ (Homonyms)
├── othoy-idiom.html    # বাগধারা (Idioms)
├── othoy-lang.html     # বাংলা ভাষা ও ব্যাকরণ (Language & Grammar)
├── othoy-letter.html   # ধ্বনি ও বর্ণ (Phonetics & Letters)
├── othoy-prov.html     # প্রবাদ-প্রবচন (Proverbs)
├── othoy-sound.html    # ধ্বনি পরিবর্তন (Sound Changes)
├── othoy-syn.html      # সমার্থক শব্দ (Synonyms)
├── othoy-term.html     # পারিভাষিক শব্দ (Terminology)
├── othoy-trans.html    # অনুবাদ (Translation)
└── othoy-word.html     # শব্দভাণ্ডার (Vocabulary)
```

## Getting started

### 1. Backend (Shared with Lexica)

Othoy shares the same Google Apps Script backend (`backend/Code.gs`) as Lexica so users can log in with the same account:

1. Ensure `backend/Code.gs` is updated with the `othoy*` sync key pattern and deployed as a **New version** in your Apps Script project.
2. In `auth.js`, confirm `API_URL` points to your `/exec` web app URL.

### 2. Frontend (GitHub Pages)

1. Push the files in this folder to your GitHub repository.
2. Enable **Settings → Pages** and choose your branch.

### 3. Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Security

- **Passwords:** 10–100 characters with upper and lower case, a number, and a symbol; salted and hashed with a server-side secret.
- **Login:** Email OTP verification on login, lockout after repeated wrong passwords, and identical error messages for unknown users.
- **Browser:** Content-Security-Policy, `no-referrer`, anti-clickjacking guard, and no `eval`.

## License

© 2026 Shuvo Khandakar. All rights reserved.
