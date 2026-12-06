import { Client, TextChannel, EmbedBuilder, Channel } from "discord.js";
import { mongoHelper } from "../../infra/db/mongodb/helpers/mongo-helper";
import { env } from "../../main/config/env";
import type { User } from "../../domain/models/user";
import { publishPodium } from "./podium-message";

export class MonthlyTopPlayersPodium {
  private messageId: string | null = null;

  public resetMessageId(): void {
    this.messageId = null;
  }

  public async updatePodium(
    client: Client,
    forceNewMessage: boolean = false
  ): Promise<void> {
    let channel =
      (client.channels.cache.get(env.monthlyTopPlayersChannelId as string) as
        | TextChannel
        | undefined) || null;
    if (!channel) {
      try {
        const fetched = await client.channels.fetch(
          env.monthlyTopPlayersChannelId as string
        );
        channel = fetched as Channel | null as TextChannel | null;
      } catch {
        channel = null;
      }
    }
    if (!channel) return;

    const collection = await mongoHelper.getCollection("monthly_user");
    const topPlayers = await collection
      .find<User>({})
      .sort({ score: -1 })
      .limit(20)
      .toArray();
    // A temporada vira as 06:00 do dia 1, no reset do scheduler; ate la o
    // ranking ainda e o do mes anterior. Antes o titulo ja trazia o mes novo a
    // partir da meia-noite, e o ranking final de cada mes ficava com o nome do
    // mes seguinte (e seria sobrescrito como se fosse o podio do mes novo).
    // Os 5 min a mais deixam a volta das 06:00 ainda no mes que termina.
    const seasonRef = new Date(Date.now() - (6 * 60 + 5) * 60 * 1000);
    const seasonLabel = seasonRef.toLocaleDateString("pt-BR", {
      month: "long",
      year: "numeric",
    });
    const title = `🏅 Top 20 Mensal — ${seasonLabel}`;
    const totalPlayers = await (
      await mongoHelper.getCollection("monthly_user")
    ).countDocuments();
    const highestScore =
      topPlayers && topPlayers.length > 0
        ? Number(topPlayers[0].score || 0)
        : 0;
    const embed = new EmbedBuilder()
      .setColor(0xffd700)
      .setAuthor({
        name: "Reality Brasil",
        iconURL: channel.guild.iconURL() || undefined,
      })
      .setTitle(title)
      .setThumbnail(channel.guild.iconURL() || null)
      .setImage(
        "https://media.discordapp.net/attachments/1162222580644708372/1274439425354371072/Capa_GitBook.png?ex=67df05b4&is=67ddb434&hm=e7f9eb86c1d74c0e1de0414f3dab11023f0820ea8431edfe0812e5afe80de930&=&format=webp&quality=lossless"
      )
      .setTimestamp();

    if (!topPlayers || topPlayers.length === 0) {
      embed.setDescription(
        "Ranking mensal com pontuação.\n" +
          "Nenhum jogador pontuou ainda nesta temporada. Volte em breve!"
      );
    } else {
      // Resumo da temporada
      const leader = topPlayers[0];
      embed.addFields({
        name: "📌 Resumo da Temporada",
        value:
          `> 👥 **Jogadores ranqueados:** ${Number(totalPlayers).toLocaleString(
            "pt-BR"
          )}\n` +
          `> 👑 **Líder atual:** ${leader?.name || "—"} (${Number(
            highestScore
          ).toLocaleString("pt-BR")} pts)\n` +
          `> 📅 **Temporada:** ${seasonLabel}\n> ㅤ`,
        inline: false,
      });

      // Exibir de baixo para cima, como nos outros pódios
      topPlayers.reverse();
      embed.setDescription(
        "Ranking mensal com pontuação.\n" +
          "Use este ranking para acompanhar a temporada vigente.\n" +
          "⚡ Dica: jogue entre 7h e 14h para pontuar mais!\n" +
          "🔎 Dica: use `/season` para ver todos os jogadores."
      );

      // Top 3 com destaque (primeiro, segundo e terceiro)
      const [third, second, first] = topPlayers.slice(-3);
      if (first) {
        embed.addFields({
          name: `<a:first:1353055748262989867> 1º — ${first.name}`,
          value: `> ⭐ **Pontos:** ${Number(first.score || 0).toLocaleString(
            "pt-BR"
          )}\n> ㅤ`,
          inline: true,
        });
      }
      if (second) {
        embed.addFields({
          name: `🥈 2º — ${second.name}`,
          value: `> ⭐ **Pontos:** ${Number(second.score || 0).toLocaleString(
            "pt-BR"
          )}\n> ㅤ`,
          inline: true,
        });
      }
      if (third) {
        embed.addFields({
          name: `🥉 3º — ${third.name}`,
          value: `> ⭐ **Pontos:** ${Number(third.score || 0).toLocaleString(
            "pt-BR"
          )}\n> ㅤ`,
          inline: true,
        });
      }

      // Separador visual
      embed.addFields({
        name: "ㅤ",
        value: "—",
        inline: false,
      });

      // Lista completa das posições (20º ao 1º), de baixo para cima
      const restPlayers = topPlayers;
      for (const [index, player] of restPlayers.entries()) {
        const position = topPlayers.length - index;
        embed.addFields({
          name: `• ${position}º — ${player.name}`,
          value: `> ⭐ **Pontos:** ${Number(player.score || 0).toLocaleString(
            "pt-BR"
          )}\n> ㅤ`,
          inline: false,
        });
      }
    }

    embed.setFooter({
      text: `Reality Brasil ・ ${new Date().toLocaleDateString("pt-BR")}`,
      iconURL: channel.guild.iconURL() || undefined,
    });

    if (forceNewMessage) {
      // retrato avulso (historico): nao e rastreado nem apaga as copias
      await channel.send({ embeds: [embed] });
      return;
    }
    this.messageId = await publishPodium(channel, this.messageId, title, embed);
  }
}
