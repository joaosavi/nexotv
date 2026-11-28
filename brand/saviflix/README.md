# Opções de logo do Saviflix

O Saviflix é o addon do Stremio do joaosavi (AIOStreams com o nexotv e a IPTV). Esta pasta guarda as cinco opções de logo em votação. A opção escolhida entra depois no `logo` e no `background` do manifest.

`opcoes.png` mostra as cinco lado a lado. Cada linha tem o ícone em 256 px, o mesmo ícone em 48 px (o tamanho da lista de addons) e o nome em fundo escuro e em fundo claro.

| Opção | Ideia | Cores |
| :--- | :--- | :--- |
| A | S que fecha num triângulo de play | violeta `#7C4DFF` a magenta `#FF3D9A` |
| B | TV retrô com o S na tela | teal `#14C8B4` e âmbar `#FFB020` |
| C | Fita de filme dobrada em S | coral `#FF5A4E` a laranja `#FF9F1C` |
| D | Play com ondas de transmissão | azul `#2F6BFF` e ciano `#22D3EE` |
| E | S geométrico vazado por um play | lima `#C6F432` |

Cada opção `<x>` tem três arquivos:

- `<x>-icone.png`: quadrado de 1254x1254, com o canto fora do quadrado arredondado transparente.
- `<x>-nome-escuro.png`: 1536x1024, ícone e nome em fundo escuro.
- `<x>-nome-claro.png`: 1536x1024, ícone e nome em fundo claro.

O comando `imagem` (motor Codex) gerou os arquivos em 28/11/2026. O PNG basta para o manifest. Um SVG redesenhado a partir da opção escolhida fica para quando o projeto precisar de vetor.
