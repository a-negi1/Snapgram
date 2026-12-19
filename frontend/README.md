# React + Vite

## Local API connection

Start the backend on port 5000 and run `npm run dev` here. In development,
API requests (`/api`) and Socket.IO (`/socket.io`) go through the Vite proxy,
so the app also works if Vite selects another available port, such as 5174.
Production builds use `VITE_API_URL` when set, or the page's own origin otherwise.
The Axios client in `src/api.js` adds the current Firebase ID token to API requests
and returns response data to callers. `src/utils.js` uses Axios to upload images
and videos directly to Cloudinary with progress updates.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
