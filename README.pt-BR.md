# SlideZap

[English](README.md) · **Português**

O SlideZap é uma ferramenta livre e gratuita para palestras. Quem apresenta envia um PDF e comanda a
palestra pelo celular. A plateia abre um link ou aponta a câmera para o QR, sem conta, e acompanha o slide,
abre os links, reage e vota.

> Em construção. Esta página lista só o que já funciona.

## O que já funciona

- Sala ao vivo: o celular troca o slide, e o telão e a plateia acompanham.
- Pareamento sem senha: um PIN de uso único para o telão e um link de uso único para o celular.
- Página da plateia: slide atual, links, reações e votação. Ela reconecta sozinha e usa HTTP comum onde o
  WebSocket é bloqueado.
- Telão comandado por teclado ou passador, que continua quando a rede cai.
- Para a plateia: ampliar o slide, rever os anteriores, copiar e compartilhar os links.
- Para quem apresenta, no celular: laser e holofote no telão, notas, cronômetro que compara o ritmo com o
  previsto, tela preta, QR grande e pausa dos slides na plateia.
- Tema claro e tema escuro.
- Um quiz opcional, desligado por padrão: a pergunta no telão, as respostas no celular, quem acerta mais
  rápido soma mais, um pódio no fim e o resultado no relatório da palestra.
- O telão guarda todos os slides e pode até ser recarregado sem rede.
- Contas com e-mail e senha, por convite ou com cadastro aberto.
- O painel: enviar um PDF, lido no próprio navegador, revisar os links dele, escrever notas, abrir a sala,
  parear os aparelhos e ver um resumo no fim.
- O relatório completo de cada palestra, ao longo do tempo e por slide, com exportação em JSON. Depois de um
  ensaio dá para zerar os números.
- Página inicial, privacidade e termos nos dois idiomas, formulário de denúncia e exclusão de conta.
- Para quem mantém o site: limpeza diária do que venceu, tetos que o mantêm nos planos grátis e scripts
  para convidar, bloquear, tirar uma palestra do ar e fazer backup.

## Rodar na sua máquina

É preciso ter Node 22.19 ou mais novo, pnpm 12 e Java 25 (exigência dos emuladores do Firebase).

```sh
pnpm install
pnpm dev
```

O `pnpm dev` sobe os emuladores do Firebase, o Worker na porta 8787 e o site na porta 5173. Ele usa o
projeto de demonstração `demo-slidezap`, que nunca alcança um projeto real do Firebase.

## Build e testes

```sh
pnpm exec playwright install chromium webkit
pnpm verify
```

O `pnpm verify` roda formatação, lint, tipos, testes de unidade e do Worker, build, limites de tamanho e
testes de tela.

## Pastas

| Pasta               | O que guarda                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `apps/web`          | O site: painel, telão, remoto e plateia (SvelteKit)                 |
| `apps/realtime`     | O Worker da Cloudflare e os Durable Objects                         |
| `packages/protocol` | Mensagens, schemas e a lógica pura da sala, usados pelos dois lados |
| `packages/ingest`   | Leitura do PDF, que roda no navegador de quem apresenta             |

## Privacidade

A plateia não tem conta: cada aparelho recebe um id aleatório e temporário, e o IP não é guardado. O PDF
original nunca sai do computador de quem apresenta. O [docs/PRIVACY.md](docs/PRIVACY.md) (em inglês) lista o
que é guardado e por quanto tempo.

## Colocar no ar

O [docs/DEPLOY.md](docs/DEPLOY.md) descreve a configuração no Firebase e na Cloudflare. O
[docs/LOAD-TEST.md](docs/LOAD-TEST.md) traz as medidas de uma sala cheia, feitas em um computador e não na
Cloudflare. Os dois estão em inglês.

## Segurança

Veja [SECURITY.md](SECURITY.md).

## Licença

[MIT](LICENSE). As fontes Sofia Sans seguem a SIL Open Font License 1.1.
