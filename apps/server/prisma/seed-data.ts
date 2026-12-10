type P = [
  name: string,
  price: number,
  desc: string,
  extra?: { variants?: object[]; addons?: object[]; featured?: boolean; stock?: number; minStock?: number; recipe?: string },
];
export const CATEGORIES: { name: string; icon: string; sector: 'Cozinha' | 'Bar' | 'Sobremesas'; items: P[] }[] = [
  {
    name: 'Café da manhã',
    icon: '☕',
    sector: 'Cozinha',
    items: [
      [
        'Tapioca de queijo coalho',
        1200,
        'Goma fresquinha com queijo coalho na chapa',
        {
          addons: [
            { name: 'Manteiga da terra', price: 200 },
            { name: 'Ovo', price: 300 },
          ],
        },
      ],
      ['Tapioca de carne de sol', 1800, 'Carne de sol desfiada com nata', { featured: true }],
      ['Cuscuz com ovo', 1300, 'Cuscuz nordestino com ovo frito e manteiga'],
      ['Cuscuz com carne de sol', 2200, 'Cuscuz com carne de sol acebolada'],
      ['Pão na chapa', 600, 'Pão francês com manteiga na chapa'],
      ['Bolo de macaxeira (fatia)', 700, 'Bolo de casa, feito todo dia', { stock: 20, minStock: 5 }],
      ['Misto quente', 1100, 'Pão de forma, queijo e presunto'],
    ],
  },
  {
    name: 'Almoço caseiro',
    icon: '🍚',
    sector: 'Cozinha',
    items: [
      ['PF de frango grelhado', 2800, 'Arroz, feijão, macarrão, salada e farofa', { featured: true }],
      ['PF de bife acebolado', 3200, 'Arroz, feijão, macarrão, salada e farofa'],
      ['Panelada', 3500, 'Panelada cearense com arroz e pirão', { stock: 12, minStock: 4 }],
      ['Galinha caipira', 4200, 'Galinha caipira guisada com arroz e pirão'],
      ['Peixe frito (serra)', 3900, 'Posta de serra frita com baião e salada'],
      ['Baião de dois (porção)', 2400, 'Com queijo coalho e nata — serve 2'],
      ['Feijoada (sábado)', 3800, 'Completa, com couve, farofa e laranja'],
      ['Omelete', 2000, 'Omelete com queijo, tomate e cebola', { addons: [{ name: 'Presunto', price: 300 }] }],
    ],
  },
  {
    name: 'Churrasco na brasa',
    icon: '🔥',
    sector: 'Cozinha',
    items: [
      [
        'Picanha (400g)',
        8900,
        'Com baião, vinagrete, farofa e mandioca',
        {
          featured: true,
          variants: [
            {
              name: 'Ponto',
              choices: [
                { name: 'Mal passada', priceDelta: 0 },
                { name: 'Ao ponto', priceDelta: 0 },
                { name: 'Bem passada', priceDelta: 0 },
              ],
            },
          ],
          recipe: '400g picanha, sal grosso. Acompanhamentos: 150g baião, 80g vinagrete, 60g farofa, 150g mandioca.',
        },
      ],
      [
        'Maminha na brasa',
        6900,
        'Serve 2, com acompanhamentos',
        {
          variants: [
            {
              name: 'Ponto',
              choices: [
                { name: 'Ao ponto', priceDelta: 0 },
                { name: 'Bem passada', priceDelta: 0 },
              ],
            },
          ],
        },
      ],
      [
        'Carne de sol na brasa',
        6500,
        'Com macaxeira, manteiga da terra e paçoca',
        {
          variants: [
            {
              name: 'Tamanho',
              choices: [
                { name: 'Meia', priceDelta: -2600 },
                { name: 'Inteira', priceDelta: 0 },
              ],
            },
          ],
        },
      ],
      ['Costela no bafo', 7200, 'Costela bovina 8h no fogo'],
      ['Linguiça artesanal', 2900, 'Porção com farofa e vinagrete'],
      ['Frango na brasa (meio)', 3600, 'Meio frango com baião e farofa'],
      ['Espetinho misto', 1500, 'Boi, frango e linguiça', { addons: [{ name: 'Queijo coalho', price: 500 }] }],
      ['Queijo coalho na brasa', 1800, 'Com melaço de cana'],
      ['Porção de macaxeira frita', 2000, 'Crocante por fora, macia por dentro'],
    ],
  },
  {
    name: 'Bebidas',
    icon: '🥤',
    sector: 'Bar',
    items: [
      ['Café coado', 400, 'Café coadinho na hora'],
      ['Café com leite', 600, 'Na xícara grande'],
      [
        'Suco natural',
        900,
        'Copo 400ml',
        {
          variants: [
            {
              name: 'Sabor',
              choices: [
                { name: 'Cajá', priceDelta: 0 },
                { name: 'Acerola', priceDelta: 0 },
                { name: 'Caju', priceDelta: 0 },
                { name: 'Goiaba', priceDelta: 0 },
                { name: 'Maracujá', priceDelta: 0 },
              ],
            },
            {
              name: 'Tamanho',
              choices: [
                { name: 'Copo', priceDelta: 0 },
                { name: 'Jarra 1L', priceDelta: 1100 },
              ],
            },
          ],
        },
      ],
      [
        'Refrigerante lata',
        600,
        '350ml',
        {
          variants: [
            {
              name: 'Sabor',
              choices: [
                { name: 'Cola', priceDelta: 0 },
                { name: 'Guaraná', priceDelta: 0 },
                { name: 'Laranja', priceDelta: 0 },
              ],
            },
          ],
          stock: 48,
          minStock: 12,
        },
      ],
      ['Refrigerante 1L', 1100, 'Garrafa 1 litro', { stock: 15, minStock: 5 }],
      [
        'Água mineral',
        400,
        '500ml',
        {
          variants: [
            {
              name: 'Tipo',
              choices: [
                { name: 'Sem gás', priceDelta: 0 },
                { name: 'Com gás', priceDelta: 100 },
              ],
            },
          ],
        },
      ],
      ['Água de coco', 700, 'Coco gelado', { stock: 30, minStock: 8 }],
      ['Cerveja 600ml', 1400, 'Bem gelada', { stock: 60, minStock: 24 }],
      ['Cerveja long neck', 900, '355ml'],
      [
        'Caipirinha',
        1800,
        'Cachaça, limão e açúcar',
        {
          variants: [
            {
              name: 'Fruta',
              choices: [
                { name: 'Limão', priceDelta: 0 },
                { name: 'Cajá', priceDelta: 200 },
                { name: 'Maracujá', priceDelta: 200 },
              ],
            },
          ],
        },
      ],
      ['Dose de cachaça', 800, 'Cachaça artesanal da região'],
    ],
  },
  {
    name: 'Sobremesas',
    icon: '🍮',
    sector: 'Sobremesas',
    items: [
      ['Pudim de leite', 900, 'Fatia generosa', { featured: true, stock: 10, minStock: 3 }],
      ['Doce de leite com queijo', 1000, 'Doce de leite caseiro com queijo coalho'],
      ['Cocada de forno', 800, 'Quentinha'],
      ['Mousse de maracujá', 900, 'Taça'],
      ['Sorvete (2 bolas)', 1000, 'Sabores da casa', { addons: [{ name: 'Calda de chocolate', price: 200 }] }],
    ],
  },
];
