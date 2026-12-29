# Автообновление промокодов EFT на coldvision.github.io

Скопируйте всё содержимое этой папки в корень вашего репозитория `coldvision/coldvision.github.io`:
- `.github/workflows/update-promos.yml`
- `scripts/update-promos.mjs`
- `promos.json` и `promos/img/*` (начальный снимок)

## Настройка в GitHub (один раз)
1. Откройте `https://github.com/coldvision/coldvision.github.io/settings/actions`.
2. В разделе **Workflow permissions** выберите **Read and write permissions** и нажмите **Save**.
3. Перейдите во вкладку **Actions → Update EFT Promo Codes** и нажмите **Run workflow** (далее будет обновляться автоматически каждые 30 минут).

После этого `Escape Desk` автоматически будет брать промокоды и скриншоты лута с `https://coldvision.github.io/promos.json` (работает в РФ без VPN).
