# Bot de Tickets + Embeds (discord.js v14)

## O que ele faz
- `/ticket`: abre um painel administrativo para adicionar categorias, escrever o texto do painel e publicar o painel em um canal.
- Cada categoria configurada pede: nome, descrição, ID da categoria do Discord onde os tickets serão criados e mensagem inicial do ticket.
- O menu publicado cria canais privados e mostra um botão para fechar o ticket.
- Ao fechar, o bot salva um transcript HTML completo em `transcripts/` antes de apagar o canal.
- `/transcripts`: envia até os 10 transcripts mais recentes para o administrador/moderador.
- `/embed`: abre um formulário para criar um embed com título, texto, cor hexadecimal e canal de destino opcional.

## Instalação no Windows
1. Instale o Node.js LTS: https://nodejs.org/
2. Extraia o ZIP em uma pasta.
3. Abra o terminal dentro da pasta do bot.
4. Execute:
   ```bash
   npm install
   ```
5. Renomeie `.env.example` para `.env` e preencha:
   - `DISCORD_TOKEN`: token do bot no Discord Developer Portal.
   - `CLIENT_ID`: Application ID do bot.
6. No Discord Developer Portal, ative **Message Content Intent** em Bot > Privileged Gateway Intents.
7. Convide o bot com os escopos `bot` e `applications.commands` e permissões para gerenciar canais, ver canais, enviar mensagens, incorporar links, ler histórico e anexar arquivos.
8. Inicie:
   ```bash
   npm start
   ```

## Como configurar
1. No servidor, use `/ticket`.
2. Clique em **Adicionar categoria** e preencha os campos.
   - O ID da categoria do Discord é o ID do canal de categoria onde os tickets ficarão.
   - Para copiar IDs, ative o Modo Desenvolvedor no Discord (Configurações > Avançado).
3. Adicione as categorias desejadas (ex.: Dúvidas, Suporte Geral, Parcerias).
4. Clique em **Editar texto do painel** para escrever o título e a mensagem.
5. Clique em **Publicar painel** e informe o ID do canal de texto.
6. Use `/embed` para criar embeds e `/transcripts` para recuperar históricos salvos.

## Importante
- Mantenha o bot online em um computador ou hospedagem. Se desligar o processo, ele para de responder.
- Os transcripts são arquivos locais. Faça backup da pasta `transcripts/` e mantenha o bot em hospedagem com armazenamento persistente.
- Crie um canal chamado `logs-tickets` se quiser que o bot também envie uma cópia do transcript para esse canal.
- O bot precisa ter permissão para gerenciar canais e visualizar/ler o histórico dos canais de ticket.
- Configure um cargo de equipe manualmente no `config.json`, no campo `staffRoleId`, colocando o ID do cargo. Assim, a equipe terá acesso aos tickets.
- Antes de usar em produção, teste em um servidor privado.
