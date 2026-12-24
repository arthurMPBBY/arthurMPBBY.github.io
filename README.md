# arthurmpbby.github.io

Meu portfólio, em [arthurmpbby.github.io](https://arthurmpbby.github.io/).

Nove mil fios em 3D formam um olho. Ao rolar a página você entra pela pupila, e os mesmos fios se tecem na forma de cada projeto: uma cesta, um vale, dois dados, um leque e um monitor.

## O que tem na página

| Projeto | O que é | Situação |
| --- | --- | --- |
| [Sua inflação](https://github.com/arthurMPBBY/sua-inflacao) | Compara a sua cesta de gastos com o IPCA | Publicado, em Python e SQL. A página tem uma versão em TypeScript |
| Livro de ofertas | O mecanismo que casa compra e venda numa bolsa | Protótipo, com mercado simulado |
| Sorte ou estratégia | Testa uma regra de compra de dólar contra o acaso e o CDI | Protótipo, com dados do Banco Central |
| Mil futuros | Mil caminhos possíveis para o mesmo investimento | Protótipo |
| [YAHCW](https://github.com/arthurMPBBY/YAHCW) | Programa para Windows | Publicado. A página tem uma demonstração simulada |

Nada aqui é recomendação de investimento.

## Rodar

Precisa do Node 24 ou mais novo.

```sh
npm install
npm run dev
```

| Comando | O que faz |
| --- | --- |
| `npm test` | Testa a lógica dos projetos e confere os dados |
| `npm run check` | Verifica os tipos |
| `npm run build` | Gera o site em `dist/` |
| `npm run data` | Baixa de novo os dados do IBGE e do Banco Central |

## Dados

`scripts/update-data.ts` busca e confere antes de gravar em `src/data`:

- IPCA: variação e peso mensal dos nove grupos, da [tabela 7060 do IBGE](https://sidra.ibge.gov.br/tabela/7060). Os grupos precisam refazer o índice geral de cada mês, com os pesos daquele mês.
- Dólar e CDI: séries 1 e 12 do [Banco Central](https://www3.bcb.gov.br/sgspub/), resumidas por semana. Não pode faltar semana nem haver salto impossível.

Se uma conferência falha, nada é gravado. O site se publica de novo todo dia 13 com os dados do mês.

## Onde fica cada coisa

- `src/lib`: a lógica dos projetos, sem depender da página. É a parte mais testada.
- `src/scene`: a cena 3D.
  - `shapes.glsl.ts`: a forma de cada seção, na ordem da página.
  - `threads.ts`: a cor e a luz dos fios.
  - `director.ts`: câmera, luz, foco e o que cada forma faz com o cursor.
  - `post.ts`: desfoque de lente, brilho e revelação.
- `src/scripts`: liga cada demonstração à sua lógica.
- `src/components`: o HTML das demonstrações.

## Decisões

- Sorte ou estratégia compara a regra com o mesmo dólar em ordem embaralhada. A busca pela melhor regra só enxerga até 2015, e os anos seguintes servem de prova.
- A cena para quando a aba fica oculta e quando uma demonstração cobre a tela.
- Em monitor rápido a cena desenha 60 a 75 quadros por segundo. Se a máquina não acompanha, a resolução cai e depois a quantidade de fios.
- Cada troca de forma tem um programa próprio na placa de vídeo, só com as duas formas que usa. Com todas juntas, a compilação levava dezenas de segundos no Windows.
- Sem WebGL, a página usa um fundo estático e continua inteira.
- Quem pede menos movimento no sistema recebe a cena parada. Também há um botão para isso.

## Publicação

Todo push na `main` passa pelos testes e é publicado pelo GitHub Actions. Em Settings > Pages, a origem precisa ser "GitHub Actions".
