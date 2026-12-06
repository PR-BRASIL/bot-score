import type { EmbedBuilder, Message, TextChannel } from "discord.js";

// Codigo do Discord para "mensagem nao existe" (alguem apagou).
const UNKNOWN_MESSAGE = 10008;

function isUnknownMessage(error: unknown): boolean {
  return (error as { code?: number } | null)?.code === UNKNOWN_MESSAGE;
}

/**
 * Publica um podio no canal, mantendo uma unica mensagem por titulo.
 *
 * - Com o id da mensagem atual: edita essa mensagem.
 * - Sem id (o bot reiniciou e so guarda o id em memoria) ou se a mensagem
 *   sumiu (alguem apagou): procura, entre as 50 mais recentes do canal, as
 *   mensagens do proprio bot com o MESMO titulo; edita a mais recente e apaga
 *   as outras, que ficariam paradas com dados velhos. Se nao houver nenhuma,
 *   envia uma nova.
 *
 * Devolve o id da mensagem que passa a ser editada.
 *
 * O fetch e forcado (`force: true`): o bot nao assina o intent de mensagens,
 * entao o cache nunca fica sabendo que uma mensagem foi apagada, e editar a
 * copia do cache dava "Unknown Message" a cada 10 minutos ate o bot reiniciar.
 */
export async function publishPodium(
  channel: TextChannel,
  messageId: string | null,
  title: string,
  embed: EmbedBuilder
): Promise<string> {
  if (messageId) {
    try {
      const message = await channel.messages.fetch({
        message: messageId,
        force: true,
      });
      await message.edit({ embeds: [embed] });
      return message.id;
    } catch (error) {
      if (!isUnknownMessage(error)) {
        throw error; // falha passageira: tenta a mesma mensagem na proxima volta
      }
    }
  }

  const copies = await findOwnCopies(channel, title);
  const [newest, ...stale] = copies;
  for (const message of stale) {
    await deleteQuietly(message, title);
  }
  if (newest) {
    try {
      await newest.edit({ embeds: [embed] });
      return newest.id;
    } catch (error) {
      if (!isUnknownMessage(error)) {
        throw error;
      }
    }
  }
  const sent = await channel.send({ embeds: [embed] });
  return sent.id;
}

/** Mensagens do proprio bot com este titulo, entre as 50 mais recentes, da mais nova para a mais velha. */
async function findOwnCopies(
  channel: TextChannel,
  title: string
): Promise<Message[]> {
  const botId = channel.client.user?.id;
  if (!botId) {
    return [];
  }
  const recent = await channel.messages.fetch({ limit: 50, cache: false });
  return [...recent.values()]
    .filter(
      (message) =>
        message.author.id === botId &&
        message.embeds.some((item) => item.title === title)
    )
    .sort((a, b) => b.createdTimestamp - a.createdTimestamp);
}

async function deleteQuietly(message: Message, title: string): Promise<void> {
  try {
    await message.delete();
    console.log(`Podio antigo apagado: "${title}" (${message.id})`);
  } catch (error) {
    if (!isUnknownMessage(error)) {
      console.error(`Falha ao apagar o podio antigo ${message.id}`, error);
    }
  }
}
