require("dotenv").config();
const fs = require("node:fs");
const path = require("node:path");
const {
  Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, EmbedBuilder,
  PermissionFlagsBits, AttachmentBuilder, ChannelType
} = require("discord.js");

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
if (!TOKEN || !CLIENT_ID) {
  console.error("Preencha DISCORD_TOKEN e CLIENT_ID no arquivo .env.");
  process.exit(1);
}

const CONFIG_FILE = path.join(__dirname, "config.json");
const TRANSCRIPT_DIR = path.join(__dirname, "transcripts");
if (!fs.existsSync(TRANSCRIPT_DIR)) fs.mkdirSync(TRANSCRIPT_DIR, { recursive: true });

function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8")); }
  catch { return { panelTitle: "Central de Atendimento", panelText: "Escolha uma categoria.", categories: [], staffRoleId: "" }; }
}
let config = loadConfig();
function saveConfig() { fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2)); }
const isAdmin = i => i.memberPermissions?.has(PermissionFlagsBits.Administrator);

const commands = [
  new SlashCommandBuilder()
    .setName("ticket").setDescription("Configurar e publicar o painel de tickets")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder()
    .setName("embed").setDescription("Criar e enviar um embed personalizado")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
  new SlashCommandBuilder()
    .setName("transcripts").setDescription("Consultar os transcripts de tickets encerrados")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
].map(c => c.toJSON());

async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(TOKEN);
  await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
  console.log("Comandos /ticket, /embed e /transcripts registrados.");
}

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent] });

function configPanel() {
  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle("⚙️ Configuração de tickets")
    .setDescription("Use os botões para configurar as categorias, o texto do painel e publicar o atendimento.")
    .addFields(
      { name: "Categorias cadastradas", value: String(config.categories.length), inline: true },
      { name: "Texto do painel", value: config.panelText.slice(0, 900) || "Não definido", inline: false }
    );
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket_add_category").setLabel("Adicionar categoria").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("ticket_panel_text").setLabel("Editar texto do painel").setStyle(ButtonStyle.Primary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ticket_publish").setLabel("Publicar painel").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket_list_categories").setLabel("Ver categorias").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket_remove_category").setLabel("Remover categoria").setStyle(ButtonStyle.Danger)
  );
  return { embeds: [embed], components: [row1, row2], ephemeral: true };
}

function makeTranscript(channel, messages) {
  const safe = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const rows = messages.map(m => {
    const attachments = [...m.attachments.values()].map(a => `<a href="${safe(a.url)}">${safe(a.name || "anexo")}</a>`).join(" · ");
    return `<article><b>${safe(m.author?.tag || "Usuário")}</b> <time>${new Date(m.createdTimestamp).toLocaleString("pt-BR")}</time><p>${safe(m.content).replace(/\n/g, "<br>")}</p>${attachments ? `<small>Anexos: ${attachments}</small>` : ""}</article>`;
  }).join("\n");
  return `<!doctype html><html lang="pt-br"><meta charset="utf-8"><title>Transcript ${safe(channel.name)}</title><style>body{font:15px Arial;background:#202225;color:#eee;max-width:900px;margin:30px auto;padding:0 18px}article{background:#2f3136;padding:14px;margin:10px 0;border-radius:8px}time,small{color:#aaa;margin-left:8px}p{white-space:normal;line-height:1.5}</style><h1>Transcript: ${safe(channel.name)}</h1><p>Servidor: ${safe(channel.guild.name)} · Canal: ${safe(channel.id)}</p>${rows}</html>`;
}

async function fetchAllMessages(channel) {
  let all = [], before;
  while (true) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!batch.size) break;
    all.push(...batch.values());
    before = batch.last().id;
    if (batch.size < 100) break;
  }
  return all.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
}

client.once("ready", () => console.log(`Online como ${client.user.tag}`));

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "ticket") {
        if (!isAdmin(interaction)) return interaction.reply({ content: "Somente administradores podem configurar os tickets.", ephemeral: true });
        return interaction.reply(configPanel());
      }

      if (interaction.commandName === "embed") {
        const modal = new ModalBuilder().setCustomId("embed_modal").setTitle("Criar embed");
        const title = new TextInputBuilder().setCustomId("embed_title").setLabel("Título").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(256);
        const description = new TextInputBuilder().setCustomId("embed_description").setLabel("Texto do embed").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(4000);
        const color = new TextInputBuilder().setCustomId("embed_color").setLabel("Cor hexadecimal (ex.: #5865F2)").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(7);
        const imageUrl = new TextInputBuilder().setCustomId("embed_image").setLabel("URL da imagem (opcional)").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(500).setPlaceholder("https://site.com/imagem.png");
        const channelId = new TextInputBuilder().setCustomId("embed_channel").setLabel("ID do canal para enviar (vazio = aqui)").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(25);
        modal.addComponents(
          new ActionRowBuilder().addComponents(title),
          new ActionRowBuilder().addComponents(description),
          new ActionRowBuilder().addComponents(color),
          new ActionRowBuilder().addComponents(imageUrl),
          new ActionRowBuilder().addComponents(channelId)
        );
        return interaction.showModal(modal);
      }

      if (interaction.commandName === "transcripts") {
        const files = fs.readdirSync(TRANSCRIPT_DIR).filter(f => f.endsWith(".html")).sort().reverse().slice(0, 10);
        if (!files.length) return interaction.reply({ content: "Ainda não há transcripts salvos.", ephemeral: true });
        const attachments = files.map(f => new AttachmentBuilder(path.join(TRANSCRIPT_DIR, f), { name: f }));
        return interaction.reply({ content: `Últimos ${attachments.length} transcripts salvos:`, files: attachments, ephemeral: true });
      }
    }

    if (interaction.isButton()) {
      if (["ticket_add_category", "ticket_panel_text", "ticket_publish", "ticket_list_categories", "ticket_remove_category"].includes(interaction.customId) || interaction.customId.startsWith("ticket_remove_confirm:") || interaction.customId === "ticket_remove_cancel") {
        if (!isAdmin(interaction)) return interaction.reply({ content: "Somente administradores podem gerenciar as categorias.", ephemeral: true });
      }
      if (interaction.customId === "ticket_add_category") {
        const modal = new ModalBuilder().setCustomId("ticket_category_modal").setTitle("Adicionar categoria");
        const name = new TextInputBuilder().setCustomId("cat_name").setLabel("Nome (ex.: Suporte)").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80);
        const desc = new TextInputBuilder().setCustomId("cat_desc").setLabel("Descrição exibida no menu").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100);
        const parent = new TextInputBuilder().setCustomId("cat_parent").setLabel("ID da categoria do Discord (canal pai)").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(25);
        const welcome = new TextInputBuilder().setCustomId("cat_text").setLabel("Texto enviado ao abrir o ticket").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1800);
        modal.addComponents(...[name, desc, parent, welcome].map(x => new ActionRowBuilder().addComponents(x)));
        return interaction.showModal(modal);
      }
      if (interaction.customId === "ticket_panel_text") {
        const modal = new ModalBuilder().setCustomId("ticket_text_modal").setTitle("Texto do painel");
        const title = new TextInputBuilder().setCustomId("panel_title").setLabel("Título do painel").setStyle(TextInputStyle.Short).setRequired(true).setValue(config.panelTitle || "Central de Atendimento").setMaxLength(256);
        const body = new TextInputBuilder().setCustomId("panel_body").setLabel("Texto de apresentação").setStyle(TextInputStyle.Paragraph).setRequired(true).setValue(config.panelText || "").setMaxLength(3500);
        modal.addComponents(new ActionRowBuilder().addComponents(title), new ActionRowBuilder().addComponents(body));
        return interaction.showModal(modal);
      }
      if (interaction.customId === "ticket_publish") {
        if (!config.categories.length) return interaction.reply({ content: "Adicione pelo menos uma categoria antes de publicar.", ephemeral: true });
        const modal = new ModalBuilder().setCustomId("ticket_publish_modal").setTitle("Publicar painel");
        const ch = new TextInputBuilder().setCustomId("panel_channel").setLabel("ID do canal onde publicar").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(25);
        modal.addComponents(new ActionRowBuilder().addComponents(ch));
        return interaction.showModal(modal);
      }
      if (interaction.customId === "ticket_list_categories") {
        const text = config.categories.length ? config.categories.map((c, i) => `**${i + 1}. ${c.name}** — ${c.description}\nCanal pai: \`${c.parentId}\``).join("\n\n") : "Nenhuma categoria cadastrada.";
        return interaction.reply({ content: text.slice(0, 1900), ephemeral: true });
      }
      if (interaction.customId === "ticket_remove_category") {
        if (!config.categories.length) return interaction.reply({ content: "Não há categorias para remover.", ephemeral: true });
        const menu = new StringSelectMenuBuilder()
          .setCustomId("ticket_remove_select")
          .setPlaceholder("Escolha a categoria que deseja remover")
          .addOptions(config.categories.map(c => ({ label: c.name.slice(0, 100), description: (c.description || "Categoria de ticket").slice(0, 100), value: c.id })));
        return interaction.reply({ content: "Selecione a categoria que deseja excluir:", components: [new ActionRowBuilder().addComponents(menu)], ephemeral: true });
      }
      if (interaction.customId.startsWith("ticket_remove_confirm:")) {
        const categoryId = interaction.customId.slice("ticket_remove_confirm:".length);
        const category = config.categories.find(c => c.id === categoryId);
        if (!category) return interaction.update({ content: "Essa categoria já foi removida ou não existe mais.", components: [] });
        config.categories = config.categories.filter(c => c.id !== categoryId);
        saveConfig();
        return interaction.update({ content: `🗑️ A categoria **${category.name}** foi removida com sucesso.`, components: [] });
      }
      if (interaction.customId === "ticket_remove_cancel") {
        return interaction.update({ content: "Remoção cancelada.", components: [] });
      }
      if (interaction.customId === "ticket_close") {
        await interaction.deferReply({ ephemeral: true });
        const messages = await fetchAllMessages(interaction.channel);
        const html = makeTranscript(interaction.channel, messages);
        const filename = `${Date.now()}-${interaction.channel.id}.html`;
        const full = path.join(TRANSCRIPT_DIR, filename);
        fs.writeFileSync(full, html, "utf8");
        const logChannelId = interaction.guild.channels.cache.find(c => c.name.toLowerCase() === "logs-tickets")?.id;
        if (logChannelId) {
          const logChannel = await interaction.guild.channels.fetch(logChannelId).catch(() => null);
          if (logChannel?.isTextBased()) await logChannel.send({ content: `Transcript salvo de **${interaction.channel.name}**.`, files: [new AttachmentBuilder(full)] }).catch(() => {});
        }
        await interaction.editReply("Transcript salvo. O ticket será apagado em 5 segundos.");
        setTimeout(() => interaction.channel.delete("Ticket encerrado; transcript salvo").catch(() => {}), 5000);
        return;
      }
    }

    if (interaction.isStringSelectMenu() && interaction.customId === "ticket_remove_select") {
      if (!isAdmin(interaction)) return interaction.reply({ content: "Somente administradores podem remover categorias.", ephemeral: true });
      const categoryId = interaction.values[0];
      const category = config.categories.find(c => c.id === categoryId);
      if (!category) return interaction.reply({ content: "Essa categoria não existe mais.", ephemeral: true });
      const confirmRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ticket_remove_confirm:${categoryId}`).setLabel("Confirmar remoção").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("ticket_remove_cancel").setLabel("Cancelar").setStyle(ButtonStyle.Secondary)
      );
      return interaction.reply({ content: `Tem certeza de que deseja remover **${category.name}**? Essa ação não pode ser desfeita.`, components: [confirmRow], ephemeral: true });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === "ticket_category_select") {
      const category = config.categories.find(c => c.id === interaction.values[0]);
      if (!category) return interaction.reply({ content: "Essa categoria não existe mais. Avise um administrador.", ephemeral: true });
      const existing = interaction.guild.channels.cache.find(c => c.topic?.includes(`ticket-owner:${interaction.user.id}`));
      if (existing) return interaction.reply({ content: `Você já tem um ticket aberto: ${existing}`, ephemeral: true });
      const parent = await interaction.guild.channels.fetch(category.parentId).catch(() => null);
      if (!parent || parent.type !== ChannelType.GuildCategory) return interaction.reply({ content: "O ID do canal pai não é uma categoria válida. Peça ao administrador para corrigir.", ephemeral: true });
      const perms = [
        { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] }
      ];
      if (config.staffRoleId) perms.push({ id: config.staffRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] });
      const channel = await interaction.guild.channels.create({
        name: `ticket-${interaction.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 90),
        type: ChannelType.GuildText, parent: parent.id,
        topic: `ticket-owner:${interaction.user.id} | categoria:${category.name}`,
        permissionOverwrites: perms
      });
      const close = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("ticket_close").setLabel("Fechar ticket e salvar transcript").setStyle(ButtonStyle.Danger));
      await channel.send({ content: `${interaction.user} | ${category.text}`, components: [close] });
      return interaction.reply({ content: `Seu ticket foi criado: ${channel}`, ephemeral: true });
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId === "ticket_category_modal") {
        const parentId = interaction.fields.getTextInputValue("cat_parent").trim();
        const parent = await interaction.guild.channels.fetch(parentId).catch(() => null);
        if (!parent || parent.type !== ChannelType.GuildCategory) return interaction.reply({ content: "Não encontrei uma categoria do Discord com esse ID.", ephemeral: true });
        if (config.categories.length >= 25) return interaction.reply({ content: "O Discord permite até 25 opções no menu.", ephemeral: true });
        const name = interaction.fields.getTextInputValue("cat_name").trim();
        config.categories.push({
          id: `cat_${Date.now()}`,
          name,
          description: interaction.fields.getTextInputValue("cat_desc").trim(),
          parentId,
          text: interaction.fields.getTextInputValue("cat_text").trim()
        });
        saveConfig();
        return interaction.reply({ content: `Categoria **${name}** cadastrada!`, ephemeral: true });
      }
      if (interaction.customId === "ticket_text_modal") {
        config.panelTitle = interaction.fields.getTextInputValue("panel_title");
        config.panelText = interaction.fields.getTextInputValue("panel_body");
        saveConfig();
        return interaction.reply({ content: "Texto do painel atualizado!", ephemeral: true });
      }
      if (interaction.customId === "ticket_publish_modal") {
        const channelId = interaction.fields.getTextInputValue("panel_channel").trim();
        const channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
        if (!channel?.isTextBased()) return interaction.reply({ content: "Não encontrei um canal de texto com esse ID.", ephemeral: true });
        const embed = new EmbedBuilder().setColor(0x5865F2).setTitle(config.panelTitle).setDescription(config.panelText);
        const menu = new StringSelectMenuBuilder().setCustomId("ticket_category_select").setPlaceholder("Selecione a categoria do ticket")
          .addOptions(config.categories.map(c => ({ label: c.name, description: c.description, value: c.id })));
        await channel.send({ embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] });
        return interaction.reply({ content: `Painel publicado em ${channel}!`, ephemeral: true });
      }
      if (interaction.customId === "embed_modal") {
        const title = interaction.fields.getTextInputValue("embed_title");
        const description = interaction.fields.getTextInputValue("embed_description");
        let color = interaction.fields.getTextInputValue("embed_color").trim() || "#5865F2";
        if (!/^#?[0-9a-fA-F]{6}$/.test(color)) return interaction.reply({ content: "Cor inválida. Use um hexadecimal, como #5865F2.", ephemeral: true });
        color = parseInt(color.replace("#", ""), 16);
        const imageUrl = interaction.fields.getTextInputValue("embed_image").trim();
        if (imageUrl && !/^https?:\/\/.+\.(?:png|jpe?g|gif|webp)(?:[?#].*)?$/i.test(imageUrl)) {
          return interaction.reply({ content: "URL de imagem inválida. Use um link direto HTTPS/HTTP para PNG, JPG, GIF ou WEBP.", ephemeral: true });
        }
        const channelId = interaction.fields.getTextInputValue("embed_channel").trim();
        const channel = channelId ? await interaction.guild.channels.fetch(channelId).catch(() => null) : interaction.channel;
        if (!channel?.isTextBased() || !channel.send) return interaction.reply({ content: "Não encontrei um canal de texto válido.", ephemeral: true });
        const embed = new EmbedBuilder().setColor(color).setTitle(title).setDescription(description).setTimestamp();
        if (imageUrl) embed.setImage(imageUrl);
        // Menções dentro de embeds são exibidas, mas não disparam notificações no Discord.
        // Repetimos os tokens no conteúdo da mensagem para que as marcações funcionem.
        const mentionTokens = [...new Set(
          `${title}\n${description}`.match(/<@!?\d+>|<@&\d+>|@everyone|@here/g) || []
        )];

        await channel.send({
          content: mentionTokens.length ? mentionTokens.join(" ") : undefined,
          embeds: [embed],
          allowedMentions: { parse: ["users", "roles", "everyone"] }
        });
        return interaction.reply({ content: `Embed enviado em ${channel}!`, ephemeral: true });
      }
    }
  } catch (error) {
    console.error(error);
    const msg = "Ocorreu um erro. Confira as permissões do bot e os IDs informados.";
    if (interaction.deferred || interaction.replied) await interaction.followUp({ content: msg, ephemeral: true }).catch(() => {});
    else await interaction.reply({ content: msg, ephemeral: true }).catch(() => {});
  }
});

registerCommands().then(() => client.login(TOKEN)).catch(err => {
  console.error("Falha ao iniciar/registrar comandos:", err);
  process.exit(1);
});
