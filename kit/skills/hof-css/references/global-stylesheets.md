# Global Stylesheet Layering

Global CSS load order is fixed in `nuxt.config.js` `css: [...]`. The boilerplate (furo-vue 2) registers three files, and the order is the cascade:

```
@openreachtech/furo-vue/lib/assets/css/furo.css   ← Furo tokens and shared classes
assets/css/variables.css                          ← app design tokens
assets/css/main.css                               ← app global styles
```

`furo.css` is the one public entry of the component library. It imports its own numbered files (`furo/0010.variables-palette-color-scale.css` to `furo/0050.furo-editor-content.css`), so the app registers `furo.css` alone and never one of those files. `@openreachtech/furo-nuxt` ships no CSS.

Rules:
- `furo.css` loads first, so an app value declared later overrides a Furo one.
- Global, cross-page styles → `assets/css/main.css`. Component-scoped styles stay in the component's `<style scoped>`.
- A new global CSS file is registered in `nuxt.config.js` at the place in the list that sets its cascade order, after `furo.css`.
