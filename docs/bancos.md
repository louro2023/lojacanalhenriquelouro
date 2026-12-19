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
- **Quota**: cache do catálogo em 120s e polling da página em 120s reduzem o
  consumo do Neon Free (a quota estourou em 19/12/2026 com cache de 10s e
  polling de 20s). Jogo novo pode levar até ~2 minutos para aparecer.
- Coleções/tabelas espelhadas: `games`, `gameRequests`/`game_requests`,
  `supporterMessages`/`supporter_messages`, `systemSettings/licenses`/
  `system_settings`.
