import { html } from '../../lib/html.js';
import { layout } from '../layout.js';
import { adminPage, field, formError, formStatus, hiddenFields } from '../components.js';

// data: { error?, username? }
export function render(ctx, { error, username = '' } = {}) {
  return layout(ctx, {
    title: 'Yönetim girişi',
    view: 'admin',
    flashInBody: true,
    body: adminPage(ctx, {
      heading: 'Yönetim girişi',
      inner: html`<form class="formbox admin-login" method="post" action="/yonetim/giris" data-lock novalidate>
${hiddenFields(ctx)}
${formError(error ? { _form: error } : {})}
${field({ name: 'username', label: 'Kullanıcı adı', value: username, required: true, autocomplete: 'username', maxlength: 40 })}
<div class="field"><label for="f-password">Parola</label><input type="password" id="f-password" name="password" required autocomplete="current-password" maxlength="200"></div>
<div class="form-actions"><button class="btn btn--primary" type="submit" data-busy="Giriliyor">Giriş yap</button></div>
${formStatus}
</form>`,
    }),
  });
}
