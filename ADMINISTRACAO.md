# Administração da loja na Vercel

O catálogo público, os downloads, o Pix, os afiliados e a comunidade continuam com os mesmos fluxos. O painel fica em `https://lojacanalhenriquelouro.vercel.app/#admin`, também acessível pelo link Administrador no rodapé.

## Configuração antes de publicar

1. No projeto da Vercel, abra **Settings → Environment Variables**. Configure no ambiente Production:
   - `ADMIN_USERNAME`: seu usuário (3 a 32 caracteres, letras, números, `_`, `.` ou `-`).
   - `ADMIN_PASSWORD`: senha exclusiva de 12 a 128 caracteres.
   - `SESSION_SECRET`: segredo aleatório de pelo menos 32 caracteres. Pode gerar um com `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`.
   - `FIREBASE_SERVICE_ACCOUNT`: conteúdo completo do JSON de uma conta de serviço do projeto Firebase `gen-lang-client-0876449043`. Obtenha em **Configurações do projeto → Contas de serviço → Gerar nova chave privada**. A conta precisa de permissão para ler e gravar no Firestore (por exemplo, Cloud Datastore User). Não coloque esse JSON no repositório ou no chat.
2. Para vários administradores, configure `ADMIN_USERS` com um array JSON, por exemplo `[{"username":"henrique","password":"SENHA_EXCLUSIVA_DE_12_OU_MAIS"},{"username":"editor","password":"OUTRA_SENHA_EXCLUSIVA_LONGA"}]`. Essa variável substitui o par `ADMIN_USERNAME`/`ADMIN_PASSWORD`. Cada pessoa usa suas próprias credenciais. Cadastros e alterações de senha são feitos nessa configuração, seguidos de novo deploy.
3. Publique os arquivos atualizados na Vercel. As variáveis só passam a valer em um novo deployment. O `vercel.json` usa npm para manter a instalação consistente com `package-lock.json`. O projeto seleciona Node.js 24 para atender aos requisitos das dependências existentes do Firebase.
4. Publique também as regras de `firestore.rules` no banco **ai-studio-playzonegameswol-b458d5ce-43ef-4e08-bcb3-342b1c7b5e0e**. No Firebase Console, selecione esse banco, abra **Regras**, cole o arquivo e publique. Alternativamente, com a CLI Firebase autenticada, execute `firebase deploy --only firestore:rules --project gen-lang-client-0876449043`; `firebase.json` seleciona o banco correto.

Nunca use prefixo `VITE_` nessas variáveis: elas devem ficar apenas no servidor. A publicação das regras é necessária para fechar a permissão pública de edição que existia no catálogo. O servidor usa o Firebase Admin SDK, que autoriza gravações com a conta de serviço.

## Uso

- Entre em `/#admin` com usuário e senha.
- Use **Adicionar** para preencher nome, capa por URL pública, link de download e demais informações. O item aparece na vitrine em tempo real para clientes conectados.
- Edite os jogos pelo painel. As alterações também se aplicam aos jogos originais cadastrados no código.
- Remova um jogo para ocultá-lo da loja. Ele fica no filtro de removidos, onde pode ser restaurado. Isso evita que os jogos originais reapareçam a partir do catálogo inicial.
- Na Vercel, capas devem usar URL pública: o disco das funções não serve como armazenamento permanente. Os arquivos de capa já incluídos no projeto continuam funcionando.
- A sessão dura oito horas e fica apenas na memória da página. Recarregar a página exige novo login. Use **Sair** ao terminar. Remover um usuário de `ADMIN_USERS` revoga seu acesso no deployment atualizado; trocar `SESSION_SECRET` invalida todas as sessões.

## Verificação após publicar

1. Confira que a loja e os links de download continuam abrindo.
2. Verifique que senha incorreta impede o login e que não é possível cadastrar um administrador pelo endpoint público de configuração inicial.
3. Adicione um item de teste e confira a vitrine em outra aba. Edite, remova, recarregue a loja e restaure o item.
4. Confirme que uma gravação direta de campos do catálogo pelo SDK público é negada pelas regras publicadas. As curtidas continuam permitidas.

As verificações locais não substituem esse teste no projeto real, pois as credenciais, as regras publicadas e as permissões IAM pertencem à hospedagem.

Referências: [Firebase Admin SDK](https://firebase.google.com/docs/admin/setup), [variáveis na Vercel](https://vercel.com/docs/environment-variables), [sistema de arquivos das funções](https://vercel.com/docs/functions/runtimes).
