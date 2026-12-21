# SlideZap

[English](README.md) · **Português**

O SlideZap é uma ferramenta livre e gratuita para palestras. Quem apresenta envia um PDF e comanda a
palestra pelo celular. A plateia abre um link ou aponta a câmera para o QR, sem conta, e acompanha o slide,
abre os links, reage e vota.

> Em construção. Esta página lista só o que já funciona.

## O que já funciona

- O monorepo, o pacote de protocolo e os testes dele.
- Um Worker que serve o site e `GET /api/config`.
- A base visual: cores, fontes e componentes.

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
original nunca sai do computador de quem apresenta.

## Segurança

Veja [SECURITY.md](SECURITY.md).

## Licença

[MIT](LICENSE). As fontes Sofia Sans seguem a SIL Open Font License 1.1.
