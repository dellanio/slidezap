# SlideZap

[English](README.md) · **Português**

Uma ferramenta grátis e de código aberto para palestras: comande os slides pelo celular enquanto a plateia
acompanha, reage e vota no dela.

**Use em [slidezap.com.br](https://slidezap.com.br)** ou rode o seu.

[![CI](https://github.com/dellanio/slidezap/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/dellanio/slidezap/actions/workflows/ci.yml)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg)](LICENSE)

![O telão: um slide, o QR code da sala, reações flutuando e uma votação com 86 votos contra 31](docs/images/big-screen.png)

_O telão. Nada cobre o slide: o código, as reações e a votação têm espaço próprio._

| ![O remoto em um celular](docs/images/remote.png)                       | ![A página da plateia em um celular, com votação aberta](docs/images/audience.png) |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| _O remoto, no celular de quem apresenta: próximo slide, notas e ritmo._ | _A página da plateia, aberta pelo QR code, durante uma votação._                   |
| ![Uma pergunta do quiz no telão](docs/images/quiz.png)                  | ![O resumo de uma palestra](docs/images/summary.png)                               |
| _Uma pergunta do quiz, com o tempo que falta._                          | _O resumo, pronto quando a palestra termina._                                      |

A interface existe em português e inglês. As imagens usam dados inventados.

## O problema

Link em slide é difícil de copiar, quem senta no fundo não consegue ler e quem apresenta fica preso ao
computador. As ferramentas que resolvem isso costumam pedir conta ou aplicativo à plateia, ou cobrar.

## O que ele faz

Quem apresenta envia um PDF e abre uma sala. A plateia lê um QR code ou abre o link que recebeu, no WhatsApp
por exemplo, sem conta e sem aplicativo.

- **O celular como controle.** Slides, notas, cronômetro que compara o ritmo com o previsto, laser e holofote,
  tela preta, QR grande e pausa dos slides na plateia.
- **Página da plateia.** Slide atual, ampliar, rever os anteriores, links para abrir, copiar e compartilhar,
  reações e votação. Slide que ainda não apareceu não é enviado.
- **Slides para levar.** No fim da palestra, a plateia pode baixar em PDF os slides que foram mostrados, a não
  ser que quem apresenta desligue isso.
- **Slides feitos para o celular.** Depois do envio, quem apresenta pode escolher um de cinco modelos e uma paleta,
  ou as cores do próprio PDF. O celular mostra o texto em letra grande, com o original a um toque; o telão mostra
  sempre o PDF. O que não dá para adaptar sem perder nada vai como foto.
- **Telão que não para.** Ele guarda todos os slides. Se a rede cai, o teclado ou o passador continua
  funcionando, e a página pode até ser recarregada.
- **Pareamento sem senha.** Um PIN de uso único para o telão e um link de uso único para o celular.
- **Quiz, opcional.** Perguntas com tempo, pontos e pódio. A resposta certa só sai do servidor quando é
  revelada.
- **Relatório.** Resumo no fim, números ao longo do tempo e por slide, e exportação em JSON. Depois de um
  ensaio dá para zerar os números.
- **Para quem mantém o site.** Convite ou cadastro aberto, denúncias, exclusão de conta, limpeza diária, tetos
  que o mantêm nos planos grátis e scripts para bloquear, tirar do ar e fazer backup.

## Como funciona

```text
 navegador de quem          Cloudflare                              Firebase
 apresenta           ┌─────────────────────────────┐   ┌─────────────────────────┐
 ┌───────────────┐   │ Worker: site e API          │──▶│ Auth: login de quem     │
 │ lê o PDF      │──▶│  ├ um objeto por sala       │   │   apresenta             │
 └───────────────┘   │  │  (WebSocket e            │   │ Firestore: contas,      │
 telão, remoto     ◀─┼─▶│   armazenamento próprio) │   │ palestras, notas,       │
 e plateia           │  └ um objeto por PDF:       │   │ relatórios              │
                     │    as imagens dos slides    │   └─────────────────────────┘
                     └─────────────────────────────┘
```

O PDF vira imagens no navegador de quem apresenta e nunca é enviado. Cada sala ao vivo é um Durable Object, que
guarda o estado e conta a cada aparelho só o que o papel dele pode saber. O celular que não consegue manter um
WebSocket consulta por HTTP comum.

| Pasta               | O que guarda                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `apps/web`          | O site: painel, telão, remoto e plateia (SvelteKit)                 |
| `apps/realtime`     | O Worker da Cloudflare e os Durable Objects                         |
| `packages/protocol` | Mensagens, schemas e a lógica pura da sala, usados pelos dois lados |
| `packages/ingest`   | Leitura do PDF, que roda no navegador de quem apresenta             |

## Instalação

É preciso ter Node 22.19 ou mais novo, pnpm 12 e Java 25 (exigência dos emuladores do Firebase).

```sh
git clone https://github.com/dellanio/slidezap.git
cd slidezap
pnpm install
pnpm dev
```

Depois abra <http://localhost:5173>. O `pnpm dev` sobe os emuladores do Firebase, o Worker na porta 8787 e o site
na porta 5173. Ele usa o projeto de demonstração `demo-slidezap`, que nunca alcança um projeto real do Firebase.

As contas são por convite até você mudar isso. Com o `pnpm dev` rodando, abra o cadastro local em outro terminal;
leva até um minuto para valer:

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/admin.mjs signup open
```

Nenhum e-mail é enviado localmente: o link que confirma o endereço aparece no terminal do `pnpm dev`.

Para colocar no ar, use a Cloudflare ([docs/DEPLOY.md](docs/DEPLOY.md)) ou um contêiner no seu servidor
([docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)); os dois guias estão em inglês.

## Limitações

- É novo. O site roda em um contêiner, em um servidor só, e ainda não passou por um evento de verdade: falta
  testar projetor, passador, Wi-Fi de evento e uma sala cheia de celulares. A rede da Cloudflare também não foi
  testada.
- Só aceita PDF, então animações e vídeos se perdem.
- Uma sala comporta 300 celulares ao mesmo tempo. Os que passam disso recebem o aviso de sala cheia.
- [O teste de carga](docs/LOAD-TEST.md) cobre uma sala por um minuto, não uma palestra inteira nem várias salas.
- Quem tem o código da sala pode invalidar o PIN do telão errando cinco vezes; o painel gera outro.
- Pular adiante libera para a plateia os slides pulados.
- Os celulares que usam a reserva por HTTP acompanham, reagem e votam, mas não jogam o quiz.
- Há um script de backup do banco, mas nenhum para restaurar.
- As páginas de privacidade e termos são um ponto de partida: quem mantém um site precisa revisá-las.

## Segurança e privacidade

A plateia não tem conta: cada aparelho recebe um id aleatório e temporário, e o IP não é guardado. O PDF
original nunca sai do computador de quem apresenta: só saem as imagens, o texto e os links dele. O
[docs/PRIVACY.md](docs/PRIVACY.md) (em inglês) lista o que é guardado e por quanto tempo.

Para relatar uma vulnerabilidade, veja [SECURITY.md](SECURITY.md).

## Build e testes

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium webkit
pnpm verify
```

O `pnpm verify` roda formatação, lint, tipos, testes de unidade e do Worker, build, limites de tamanho e
testes de tela. No Linux, o WebKit pode pedir bibliotecas do sistema:
`pnpm exec playwright install-deps webkit`.

O que mudou em cada versão está em [docs/releases](docs/releases/0.1.0.md) (em inglês).

## Licença

[MIT](LICENSE). Fontes e ícones de terceiros estão em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
