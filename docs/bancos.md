# Bancos da loja: Neon + Firebase (troca manual)

A loja usa **dois bancos ao mesmo tempo**: Neon Postgres e Firebase/Firestore.
Um é o **principal** (leitura/escrita) e o outro recebe **espelho de toda
escrita** (escrita dupla). Se a leitura no principal falhar (ex.: quota do
Neon Free estourada), a API tenta o outro banco antes de retornar erro 503.
Assim os dois ficam atualizados e a loja não fica vazia se um cair.

## Como trocar o banco principal (manual)

1. Na Vercel: projeto `lojacanalhenriquelouro` → **Settings → Environment Variables**.
2. Altere `DB_PROVIDER` para `neon` ou `firebase` (sem a variável, o padrão é `neon`).
3. Faça **redeploy** (Deployments → ⋯ no último deploy → Redeploy).
4. Confira a loja: o catálogo deve carregar normalmente.

> A troca vale para leitura e escrita. Como toda escrita é espelhada no outro
> banco, trocar de volta depois não perde dados (exceto escritas cujo espelho
> falhou — elas aparecem nos logs da Vercel como "espelho no secundario falhou").

## Catálogo reserva (snapshot estático)

Se os **dois** bancos falharem na leitura (ex.: quota gratuita do Neon e do
Firebase estouradas ao mesmo tempo, como em 19–20/12/2026), `/api/games` e
`/api/settings` servem o snapshot versionado em
`api/_lib/fallback-catalog.json` — a loja mostra o catálogo completo em vez
de ficar vazia (curtidas/pedidos/admin continuam dependendo dos bancos).
O snapshot inclui **todos** os itens de todas as guias/categorias (jogos PS5,
PS4 e homebrews/itens dos vídeos), sem nenhum filtro. O uso do reserva
aparece nos logs da Vercel como "servindo catalogo reserva".

### Como atualizar o snapshot

Com os bancos saudáveis (catálogo carregando normalmente):

```bash
node scripts/refresh-fallback.mjs
```

O script busca `/api/games` e `/api/settings` da loja no ar, valida o
catálogo (mais de 100 itens e homebrews presentes) e grava o JSON com
`generatedAt`. Se a API estiver fora ou o catálogo vier pequeno/incompleto,
ele falha **sem sobrescrever** o snapshot atual. Depois é só commit/push +
deploy. Atualize o snapshot periodicamente (ex.: após adicionar jogos novos
no admin) para o reserva não ficar defasado.

## Variáveis de ambiente necessárias na Vercel

| Variável | Obrigatória? | Para quê |
|---|---|---|
| `DATABASE_URL` (ou `POSTGRES_URL`) | Sim (já existe) | Conexão com o Neon, provisionada pela integração Vercel/Neon |
| `DB_PROVIDER` | Não | `neon` (padrão) ou `firebase` — banco principal |
| `FIREBASE_SERVICE_ACCOUNT` | **Sim** | JSON da chave de service account do projeto Firebase. Testado em 19/12/2026: sem credencial, o Firestore **recusa listagens** (catálogo, pedidos, mensagens retornam 403 — as regras publicadas só liberam leitura de documento único, ex.: configurações) e recusa a gravação de jogos pelo admin. Com a service account, leitura e escrita funcionam ignorando as regras. Era a mesma variável usada antes da migração |
| `FIREBASE_PROJECT_ID` | Não | Só se o projeto mudar; padrão vem de `firebase-applet-config.json` |
| `FIREBASE_DATABASE_ID` | Não | Só se o banco Firestore mudar; padrão vem de `firebase-applet-config.json` |
| `FIREBASE_API_KEY` | Não | Opcional nas chamadas REST sem service account |

Nunca cole a service account no código nem no Git — só na Vercel.

## Como obter a FIREBASE_SERVICE_ACCOUNT (obrigatória; confira se já existe na Vercel)

1. Console do Firebase → projeto da loja → ⚙️ **Configurações do projeto → Contas de serviço**.
2. **Gerar nova chave privada** → baixa um JSON.
3. Na Vercel, crie `FIREBASE_SERVICE_ACCOUNT` com o conteúdo inteiro do JSON
   (em uma linha só) e faça redeploy.

## Observações

- **Dados antigos**: o Firestore estava congelado desde 16/12/2026. Jogos,
  curtidas e pedidos criados só no Neon depois disso **não** estão no Firebase
  até serem editados/curtidos de novo (a escrita dupla só espelha escritas
  novas). Antes de confiar no Firebase como principal, confira o catálogo;
  se faltar jogo recente, edite/salve ele no admin com o Neon como principal
  para espelhar, ou peça uma sincronização completa.
- **Quota**: cache do catálogo em 1800s (stale-while-revalidate de 7200s) e
  polling da página em 1800s (pausado com a aba oculta) reduzem o consumo
  dos planos gratuitos (as quotas do Neon e do Firebase estouraram em
  19–20/12/2026). Jogo novo pode levar até ~30 minutos para aparecer; se
  os dois bancos caírem, o catálogo reserva cobre a vitrine. A paginação
  (24 itens/página) é só exibição no navegador: a API entrega o catálogo
  inteiro de uma vez (busca, filtro de gênero e contagens das guias usam a
  lista completa), então menos itens por página não reduz leitura de banco
  — quem economiza é cache + polling. Reduzir de verdade a leitura por
  visitante exigiria paginação/busca no servidor, o que mudaria busca e
  contagens; não foi feito.
- **Homebrew mais rápido**: `GET /api/homebrew` lê só `category='homebrew'`
  (filtro no SQL do Neon / `runQuery` no Firestore, ~6 itens em vez de ~186)
  com cache curto (300s + stale-while-revalidate de 900s). A guia Arquivo
  dos Vídeos busca esse endpoint a cada 5 min (só com a guia ativa e a aba
  visível), então homebrew novo dos vídeos aparece em ~5 minutos, enquanto
  os jogos seguem no cache/polling de 30 min. Se os dois bancos falharem,
  serve o catálogo reserva filtrado só homebrew.
- Coleções/tabelas espelhadas: `games`, `gameRequests`/`game_requests`,
  `supporterMessages`/`supporter_messages`, `systemSettings/licenses`/
  `system_settings`.
