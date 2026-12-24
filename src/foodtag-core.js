/* ================= Camada de identificação alimentar: interpretação dos registros (lógica pura, sem tela) =================
   Lê a DESCRIÇÃO ORIGINAL de cada registro (USDA em inglês, TACO em português) e, para alimentos sem descrição de fonte (nativos e
   pessoais), o próprio nome. Devolve o alimento principal e características de um vocabulário controlado. Regras:
   - chave ausente = desconhecida (nunca vira "sem"); "sem" só quando a fonte diz;
   - o que não for reconhecido fica sem alimento principal (continua na busca por texto) e é marcado para revisão;
   - nada aqui lê nem altera valores nutricionais, porções ou IDs. */
const FT_VER = 2;
const ftNm = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim();

/* dimensões, na ordem em que são perguntadas */
const FT_DIMS = [
  ['corte', 'Qual parte ou corte?'], ['tipo', 'Qual o tipo?'], ['preparo', 'Qual o preparo?'], ['cob', 'Tem empanamento ou cobertura?'],
  ['comp', 'Preparo complementar?'], ['pele', 'Pele'], ['osso', 'Osso'], ['gordura', 'Gordura aparente'], ['forma', 'Apresentação'],
  ['sal', 'Sal'], ['acucar', 'Açúcar'], ['origem', 'Origem']
];
const FT_LBL = {
  corte: { peito: 'Peito', coxa: 'Coxa', sobrecoxa: 'Sobrecoxa', perna: 'Perna inteira', asa: 'Asa', figado: 'Fígado', coracao: 'Coração', moela: 'Moela', pe: 'Pé', pescoco: 'Pescoço', dorso: 'Dorso', pele: 'Só a pele', moida: 'Moída', costela: 'Costela', lingua: 'Língua', rim: 'Rim', file: 'Filé-mignon', iscas: 'Iscas', bucho: 'Bucho', presunto: 'Presunto', inteiro: 'Inteiro', acem: 'Acém', patinho: 'Patinho', contrafile: 'Contrafilé', 'coxao-mole': 'Coxão mole', 'coxao-duro': 'Coxão duro', lagarto: 'Lagarto', maminha: 'Maminha', picanha: 'Picanha', alcatra: 'Alcatra', cupim: 'Cupim', fraldinha: 'Fraldinha', musculo: 'Músculo', paleta: 'Paleta', peitobov: 'Peito', capacontra: 'Capa de contrafilé', miolo: 'Miolo de alcatra', lombo: 'Lombo', pernil: 'Pernil', bisteca: 'Bisteca', clara: 'Clara', gema: 'Gema' },
  tipo: { branco: 'Branco', integral: 'Integral', parboilizado: 'Parboilizado', selvagem: 'Selvagem', semi: 'Semidesnatado', desnatado: 'Desnatado', carioca: 'Carioca', preto: 'Preto', fradinho: 'Fradinho', corda: 'De corda', vermelho: 'Vermelho', 'branco-f': 'Branco', frances: 'Francês', forma: 'De forma', centeio: 'De centeio', aveia: 'De aveia', salmao: 'Salmão', atum: 'Atum', sardinha: 'Sardinha', bacalhau: 'Bacalhau', tilapia: 'Tilápia', merluza: 'Merluza', truta: 'Truta', cavala: 'Cavala', arenque: 'Arenque', bagre: 'Bagre', codorna: 'De codorna', mussarela: 'Muçarela', prato: 'Prato', minas: 'Minas', parmesao: 'Parmesão', cheddar: 'Cheddar', ricota: 'Ricota', cottage: 'Cottage', requeijao: 'Requeijão', suico: 'Suíço', 'lactose-zero': 'Sem lactose', doce: 'Doce', inglesa: 'Inglesa', corvina: 'Corvina', pescada: 'Pescada', pescadinha: 'Pescadinha', abadejo: 'Abadejo', cacao: 'Cação', lambari: 'Lambari', pintado: 'Pintado', corimbata: 'Corimbatá' },
  preparo: { cru: 'Cru', cozido: 'Cozido', grelhado: 'Grelhado', assado: 'Assado', frito: 'Frito', refogado: 'Refogado', ensopado: 'Ensopado', braseado: 'Cozido lentamente', vapor: 'No vapor', microondas: 'Micro-ondas', torrado: 'Torrado', defumado: 'Defumado', espeto: 'Assado no espeto', mexido: 'Mexido', omelete: 'Omelete', poche: 'Cozido em água' },
  cob: { empanado: 'Empanado', enfarinhado: 'Enfarinhado', milanesa: 'À milanesa', retirado: 'Empanamento removido', sem: 'Sem cobertura' },
  comp: { molho: 'Com molho', semmolho: 'Sem molho', marinado: 'Marinado', salmoura: 'Em salmoura', recheado: 'Recheado', gratinado: 'Gratinado', gordura: 'Com gordura no preparo', semgordura: 'Sem gordura no preparo', legumes: 'Com legumes', queijo: 'Com queijo', feijao: 'Com feijão', carnes: 'Com carne, frango ou peixe' },
  pele: { com: 'Com pele', sem: 'Sem pele' }, osso: { com: 'Com osso', sem: 'Sem osso' }, gordura: { com: 'Com a gordura', sem: 'Só a parte magra' },
  forma: { po: 'Em pó', liquido: 'Líquido', lata: 'Enlatado', congelado: 'Congelado', seco: 'Seco', fatiado: 'Fatiado', condensado: 'Condensado', evaporado: 'Evaporado' },
  sal: { com: 'Com sal', sem: 'Sem sal', reduzido: 'Menos sódio' }, acucar: { com: 'Com açúcar', sem: 'Sem açúcar' },
  origem: { lanchonete: 'De fast-food', restaurante: 'De restaurante', fora: 'De restaurante ou fast-food', precozido: 'Pré-cozido', industrial: 'Industrializado', caseiro: 'Caseiro', cru: 'Feito do cru', congelado: 'De congelado', lata: 'De lata', fresco: 'De fresco' }
};

/* alimento principal: chave -> [rótulo, primeiros segmentos em inglês (USDA), nomes em português (TACO, nativos e busca)] */
const FT_A = {
  frango: ['Frango', 'chicken|chicken breast|chicken thigh|chicken drumstick|chicken leg|chicken wing|chicken "wings"|chicken breast tenders|chicken tenders or strips', 'frango|galinha'],
  peru: ['Peru', 'turkey', 'peru'], 'carne-bovina': ['Carne bovina', 'beef', 'carne bovina|carne de boi|carne|boi'], 'carne-suina': ['Carne suína', 'pork', 'porco|carne de porco|carne suina'],
  cordeiro: ['Cordeiro', 'lamb', 'cordeiro|carneiro'], vitela: ['Vitela', 'veal', 'vitela'], pato: ['Pato', 'duck', 'pato'],
  peixe: ['Peixe', 'fish', 'peixe'], camarao: ['Camarão', 'shrimp', 'camarao'], ovo: ['Ovo', 'egg|eggs|egg omelet or scrambled egg|egg white|egg white omelet', 'ovo|ovos|omelete'],
  leite: ['Leite', 'milk', 'leite'], 'leite-soja': ['Bebida de soja', 'soy milk|soymilk', 'leite de soja|bebida de soja'], iogurte: ['Iogurte', 'yogurt', 'iogurte'], queijo: ['Queijo', 'cheese', 'queijo'], manteiga: ['Manteiga', 'butter', 'manteiga'], margarina: ['Margarina', 'margarine', 'margarina'], 'creme-leite': ['Creme de leite', 'cream', 'creme de leite'],
  arroz: ['Arroz', 'rice', 'arroz'], feijao: ['Feijão', 'beans|black beans|pinto beans|kidney beans|white beans', 'feijao|feijao de corda'], lentilha: ['Lentilha', 'lentils', 'lentilha'], grao: ['Grão-de-bico', 'chickpeas', 'grao de bico'], ervilha: ['Ervilha', 'peas|green peas', 'ervilha'], soja: ['Soja', 'soybeans', 'soja'],
  macarrao: ['Macarrão', 'pasta|noodles|spaghetti', 'macarrao'], pao: ['Pão', 'bread', 'pao'], bolo: ['Bolo', 'cake', 'bolo'], biscoito: ['Biscoito', 'cookies|cookie|crackers', 'biscoito|bolacha'], aveia: ['Aveia', 'oatmeal', 'aveia'], cereal: ['Cereal matinal', 'cereals ready to eat', 'cereal matinal|cereal'],
  batata: ['Batata', 'potato|potatoes', 'batata|batatinha'], 'batata-doce': ['Batata-doce', 'sweet potato|sweet potatoes', 'batata doce'], mandioca: ['Mandioca', 'cassava', 'mandioca|aipim|macaxeira'], milho: ['Milho', 'corn', 'milho'],
  abobora: ['Abóbora', 'pumpkin|squash', 'abobora|jerimum'], abobrinha: ['Abobrinha', 'summer squash', 'abobrinha'], cenoura: ['Cenoura', 'carrots', 'cenoura'], brocolis: ['Brócolis', 'broccoli', 'brocolis'], 'couve-flor': ['Couve-flor', 'cauliflower', 'couve flor'], couve: ['Couve', 'collards|kale', 'couve'], repolho: ['Repolho', 'cabbage', 'repolho'], alface: ['Alface', 'lettuce', 'alface'], tomate: ['Tomate', 'tomatoes|tomato', 'tomate'], cebola: ['Cebola', 'onions', 'cebola'], espinafre: ['Espinafre', 'spinach', 'espinafre'], beterraba: ['Beterraba', 'beets', 'beterraba'], berinjela: ['Berinjela', 'eggplant', 'berinjela'], quiabo: ['Quiabo', 'okra', 'quiabo'], vagem: ['Vagem', 'green beans', 'vagem'], pimentao: ['Pimentão', 'peppers', 'pimentao'], cogumelo: ['Cogumelo', 'mushroom|mushrooms', 'cogumelo'], pepino: ['Pepino', 'cucumber', 'pepino'],
  banana: ['Banana', 'bananas|banana', 'banana'], maca: ['Maçã', 'apples|apple', 'maca'], laranja: ['Laranja', 'oranges|orange', 'laranja'], mamao: ['Mamão', 'papayas|papaya', 'mamao'], manga: ['Manga', 'mangos|mango', 'manga'], abacaxi: ['Abacaxi', 'pineapple', 'abacaxi'], uva: ['Uva', 'grapes', 'uva'], morango: ['Morango', 'strawberries', 'morango'], melancia: ['Melancia', 'watermelon', 'melancia'], pera: ['Pera', 'pears|pear', 'pera'], pessego: ['Pêssego', 'peaches|peach', 'pessego'], abacate: ['Abacate', 'avocados|avocado', 'abacate'], ameixa: ['Ameixa', 'plums|plum', 'ameixa'],
  'suco-laranja': ['Suco de laranja', 'orange juice', 'suco de laranja'], 'suco-uva': ['Suco de uva', 'grape juice', 'suco de uva'], 'suco-maca': ['Suco de maçã', 'apple juice', 'suco de maca'],
  oleo: ['Óleo', 'oil', 'oleo'], amendoim: ['Amendoim', 'peanuts', 'amendoim'], sopa: ['Sopa', 'soup', 'sopa'], linguica: ['Linguiça', 'sausage|pork sausage', 'linguica'], presunto: ['Presunto', 'ham', 'presunto'], sorvete: ['Sorvete', 'ice creams|ice cream', 'sorvete']
};
/* vocabulário ampliado: só identidades simples; pratos compostos continuam sem alimento principal */
Object.assign(FT_A, {
  amendoa: ['Amêndoa', 'nuts>almonds', 'amendoa'], noz: ['Noz', 'nuts>walnuts', 'noz|nozes'], 'castanha-caju': ['Castanha-de-caju', 'nuts>cashew nuts', 'castanha de caju'], 'castanha-para': ['Castanha-do-pará', 'nuts>brazilnuts', 'castanha do para|castanha do brasil'], 'castanha-portuguesa': ['Castanha-portuguesa', 'nuts>chestnuts', 'castanha portuguesa'], 'noz-peca': ['Noz-pecã', 'nuts>pecans', 'noz peca'], pistache: ['Pistache', 'nuts>pistachio nuts', 'pistache'], macadamia: ['Macadâmia', 'nuts>macadamia nuts', 'macadamia'], avela: ['Avelã', 'nuts>hazelnuts or filberts', 'avela'], coco: ['Coco', 'nuts>coconut meat', 'coco'], girassol: ['Semente de girassol', 'seeds>sunflower seed kernels', 'semente de girassol'], gergelim: ['Gergelim', 'seeds>sesame seed kernels|seeds>sesame seeds', 'gergelim'], linhaca: ['Linhaça', 'seeds>flaxseed', 'linhaca'],
  caranguejo: ['Caranguejo', 'crustaceans>crab', 'caranguejo|siri'], lagosta: ['Lagosta', 'crustaceans>lobster', 'lagosta'], ostra: ['Ostra', 'mollusks>oyster', 'ostra'], vongole: ['Vôngole', 'mollusks>clam', 'vongole'], vieira: ['Vieira', 'mollusks>scallop', 'vieira'], mexilhao: ['Mexilhão', 'mollusks>mussel', 'mexilhao'], lula: ['Lula', 'mollusks>squid', 'lula'], polvo: ['Polvo', 'mollusks>octopus', 'polvo'],
  bisao: ['Carne de bisão', 'game meat>bison', 'bisao'], veado: ['Carne de veado', 'game meat>deer', 'veado'], coelho: ['Coelho', 'game meat>rabbit', 'coelho'], avestruz: ['Avestruz', 'ostrich', 'avestruz'], emu: ['Carne de emu', 'emu', 'emu'], ganso: ['Ganso', 'goose', 'ganso'], faisao: ['Faisão', 'pheasant', 'faisao'], codorna: ['Codorna', 'quail', 'codorna'],
  farinha: ['Farinha', 'flour|wheat flour|corn flour|rye flour|rice flour', 'farinha'], aspargo: ['Aspargo', 'asparagus', 'aspargo'], 'feijao-lima': ['Feijão-de-lima', 'lima beans', 'feijao de lima'], cereja: ['Cereja', 'cherries', 'cereja'], damasco: ['Damasco', 'apricots|apricot', 'damasco'], toranja: ['Toranja', 'grapefruit', 'toranja'], tofu: ['Tofu', 'tofu', 'tofu'], quinoa: ['Quinoa', 'quinoa', 'quinoa'], 'banana-terra': ['Banana-da-terra', 'plantains|plantain', 'banana da terra'], bruxelas: ['Couve-de-bruxelas', 'brussels sprouts', 'couve de bruxelas'], mostarda: ['Folha de mostarda', 'mustard greens', 'folha de mostarda'], 'folha-nabo': ['Folha de nabo', 'turnip greens', 'folha de nabo'], rabanete: ['Rabanete', 'radishes|radish', 'rabanete'], nabo: ['Nabo', 'turnips|turnip', 'nabo'], salsao: ['Salsão', 'celery', 'salsao|aipo'], mirtilo: ['Mirtilo', 'blueberries', 'mirtilo'], framboesa: ['Framboesa', 'raspberries', 'framboesa'], figo: ['Figo', 'figs|fig', 'figo'], tangerina: ['Tangerina', 'tangerines|tangerine', 'tangerina|mexerica|bergamota'], azeitona: ['Azeitona', 'olives', 'azeitona'], picles: ['Picles', 'pickles', 'picles'], alcachofra: ['Alcachofra', 'artichokes|artichoke', 'alcachofra'], goiaba: ['Goiaba', 'guavas|guava', 'goiaba'], maracuja: ['Maracujá', '', 'maracuja'], melao: ['Melão', 'melons', 'melao'], limao: ['Limão', 'lemons|limes|lemon|lime', 'limao'],
  bagel: ['Bagel', 'bagels|bagel', 'bagel'], paozinho: ['Pãozinho', 'roll|rolls', 'paozinho'], rosquinha: ['Rosquinha (donut)', 'doughnut|doughnuts', 'rosquinha|donut'], muffin: ['Muffin', 'muffin|muffins', 'muffin'], waffle: ['Waffle', 'waffle|waffles', 'waffle'], panqueca: ['Panqueca', 'pancakes', 'panqueca'], torta: ['Torta', 'pie', 'torta'], croissant: ['Croissant', 'croissant|croissants', 'croissant'], pudim: ['Pudim', 'puddings', 'pudim'], doce: ['Doce ou bala', 'candies', 'bala'], chocolate: ['Chocolate', '', 'chocolate'], pipoca: ['Pipoca', 'snacks>popcorn', 'pipoca'], 'batata-chips': ['Batata chips', 'snacks>potato chips', 'batata chips'], tortilha: ['Salgadinho de tortilha', 'snacks>tortilla chips', 'salgadinho de tortilha'], pretzel: ['Pretzel', 'snacks>pretzels', 'pretzel'], 'biscoito-arroz': ['Biscoito de arroz', 'snacks>rice cakes', 'biscoito de arroz'], 'barra-cereal': ['Barra de cereal ou granola', 'snacks>granola bars|snacks>granola bar', 'barra de cereal|barra de granola'],
  'molho-salada': ['Molho para salada', 'salad dressing', 'molho para salada'], molho: ['Molho', 'sauce|gravy', 'molho'], 'pasta-amendoim': ['Pasta de amendoim', 'peanut butter', 'pasta de amendoim'], maionese: ['Maionese', 'mayonnaise|salad dressing>mayonnaise', 'maionese'], salsicha: ['Salsicha', 'frankfurter', 'salsicha'], mortadela: ['Mortadela', 'bologna', 'mortadela'], salame: ['Salame', 'salami', 'salame'], bacon: ['Bacon', 'bacon|pork bacon', 'bacon|toucinho'], xarope: ['Xarope', 'syrups', 'xarope'],
  'suco-toranja': ['Suco de toranja', 'grapefruit juice', 'suco de toranja'], 'suco-abacaxi': ['Suco de abacaxi', 'pineapple juice', 'suco de abacaxi'], 'suco-limao': ['Suco de limão', 'lemon juice|lime juice', 'suco de limao'], 'suco-tomate': ['Suco de tomate', 'tomato juice', 'suco de tomate'], cha: ['Chá', 'beverages>tea', 'cha'], cafe: ['Café', 'beverages>coffee', 'cafe'], vinho: ['Vinho', 'alcoholic beverage>wine', 'vinho'], cerveja: ['Cerveja', 'alcoholic beverage>beer', 'cerveja'], refrigerante: ['Refrigerante', '', 'refrigerante'], achocolatado: ['Leite achocolatado', 'chocolate milk|milk>chocolate', 'leite achocolatado|achocolatado'], acucar: ['Açúcar', '', 'acucar'],
  tapioca: ['Tapioca', '', 'tapioca'], cuscuz: ['Cuscuz', '', 'cuscuz'], 'pao-queijo': ['Pão de queijo', '', 'pao de queijo'], coxinha: ['Coxinha', '', 'coxinha'], pastel: ['Pastel', '', 'pastel'], quibe: ['Quibe', '', 'quibe|kibe'], acaraje: ['Acarajé', '', 'acaraje'], pamonha: ['Pamonha', '', 'pamonha'], pacoca: ['Paçoca', '', 'pacoca'], rapadura: ['Rapadura', '', 'rapadura'], farofa: ['Farofa', '', 'farofa'], polenta: ['Polenta ou angu', '', 'polenta|angu'], nhoque: ['Nhoque', '', 'nhoque'], canjica: ['Canjica', '', 'canjica'], hamburguer: ['Hambúrguer', '', 'hamburguer'], almondega: ['Almôndega', 'meatballs', 'almondega|almondegas']
});
/* espécies de peixe digitadas ou escritas sozinhas: alimento "peixe" + tipo */
const FT_ESP = { salmao: 'salmao', atum: 'atum', sardinha: 'sardinha', bacalhau: 'bacalhau', tilapia: 'tilapia', merluza: 'merluza', truta: 'truta', cavala: 'cavala', corvina: 'corvina', pescada: 'pescada', pescadinha: 'pescadinha', abadejo: 'abadejo', cacao: 'cacao', lambari: 'lambari', pintado: 'pintado', corimbata: 'corimbata' };
const FT_EN = {}, FT_PT = [];
Object.keys(FT_A).forEach(k => { const [, en, pt] = FT_A[k]; en.split('|').forEach(x => { if (x) FT_EN[x] = k; }); pt.split('|').forEach(x => FT_PT.push([x, k])); });
Object.keys(FT_ESP).forEach(x => FT_PT.push([x, 'peixe']));
FT_PT.sort((a, b) => b[0].length - a[0].length);
const FT_CARNE = new Set(['frango', 'peru', 'carne-bovina', 'carne-suina', 'cordeiro', 'vitela', 'pato', 'peixe', 'camarao', 'bisao', 'veado', 'coelho', 'avestruz', 'emu', 'ganso', 'faisao', 'codorna', 'lula', 'polvo', 'lagosta', 'caranguejo']);
const FT_GRAO = new Set(['arroz', 'feijao', 'lentilha', 'grao', 'ervilha', 'soja', 'macarrao', 'batata', 'batata-doce', 'mandioca', 'milho', 'abobora', 'abobrinha', 'cenoura', 'brocolis', 'couve-flor', 'couve', 'repolho', 'quiabo', 'vagem', 'espinafre', 'beterraba']);

/* [dimensão, valor, expressão em inglês] — a primeira que casar vale para a dimensão */
const FT_EN_RULES = [
  ['cob', 'retirado', /coating not eaten|coating removed|breading removed/],
  ['cob', 'sem', /\bnot (breaded|coated)\b|\bwithout (breading|coating)\b|\bno coating\b|\bunbreaded\b/],
  ['cob', 'empanado', /\bbreaded\b|\bbatter(ed)?\b/],
  ['cob', 'enfarinhado', /\bfloured\b|\bfried flour\b/],
  ['preparo', 'espeto', /\brotisserie\b/], ['preparo', 'refogado', /\bstir fried\b|\bsauteed\b/], ['preparo', 'frito', /\b(pan |deep )?fried\b|\bfrench fried\b/], ['preparo', 'ensopado', /\bstewed\b/], ['preparo', 'braseado', /\bbraised\b/],
  ['preparo', 'assado', /\bbaked\b|\broasted\b|\bdry heat\b/], ['preparo', 'grelhado', /\bgrilled\b|\bbroiled\b|\bpan broil(ed)?\b/], ['preparo', 'vapor', /\bsteamed\b/], ['preparo', 'cozido', /\bboiled\b|\bsimmered\b/], ['preparo', 'poche', /\bpoached\b/],
  ['preparo', 'microondas', /\bmicrowaved?\b/], ['preparo', 'defumado', /\bsmoked\b/], ['preparo', 'torrado', /\btoasted\b/], ['preparo', 'mexido', /\bscrambled\b/], ['preparo', 'omelete', /\bomelet\b/], ['preparo', 'cru', /(?<!from )\braw\b|(?<!from )\buncooked\b|\bunprepared\b/],
  ['comp', 'semmolho', /\bwithout sauce\b|\bno sauce\b/], ['comp', 'molho', /\bwith( [a-z]+)? sauce\b|\bwith gravy\b|\bin sauce\b/], ['comp', 'marinado', /\bmarinade\b|\bmarinated\b/], ['comp', 'salmoura', /\bwith added solution\b|\bin brine\b/], ['comp', 'recheado', /\bstuffed\b/],
  ['comp', 'semgordura', /\bno added fat\b|\bfat not added\b/], ['comp', 'gordura', /\bfat added\b|\bmade with (oil|butter|margarine)\b/], ['comp', 'carnes', /\bwith [a-z ]{0,16}(chicken|beef|pork|meat(?! drippings)|seafood|shrimp|fish|turkey|ham)\b/], ['comp', 'legumes', /\bwith [a-z ]{0,24}vegetables\b|\bwith (carrots|peas|tomatoes)\b/], ['comp', 'queijo', /\bwith cheese\b/], ['comp', 'feijao', /\bwith beans\b/],
  ['pele', 'sem', /\bskin( coating)? not eaten\b|\bskinless\b|\bwithout skin\b|\bskin removed\b|\bskin and bone removed\b|\bmeat only\b/], ['pele', 'com', /\bskin( coating)? eaten\b|\bmeat and skin\b|\bwith skin\b|\bskin on\b/],
  ['osso', 'sem', /\bboneless\b|\bbone removed\b/], ['osso', 'com', /\bbone in\b|\bwith bone\b/],
  ['gordura', 'sem', /\bseparable lean only\b|\blean only\b/], ['gordura', 'com', /\blean and fat\b/],
  ['forma', 'po', /\bpowder(ed)?\b|\bmilk dry\b/], ['forma', 'condensado', /\bcondensed\b/], ['forma', 'evaporado', /\bevaporated\b/], ['forma', 'liquido', /\bfluid\b/], ['forma', 'lata', /(?<!from )\bcanned\b/], ['forma', 'congelado', /(?<!from )\bfrozen\b/], ['forma', 'seco', /\bdried\b|\bdehydrated\b/], ['forma', 'fatiado', /\bsliced\b/],
  ['sal', 'sem', /\bwithout salt\b|\bno salt added\b|\bunsalted\b/], ['sal', 'reduzido', /\b(low|reduced|less) sodium\b/], ['sal', 'com', /\bwith salt\b|\bsalt added\b|\bsalted\b/],
  ['acucar', 'sem', /\bunsweetened\b|\bno sugar added\b|\bsugar free\b|\bwithout sugar\b/], ['acucar', 'com', /\bsweetened\b|\bwith sugar\b|\bsugared\b/],
  ['origem', 'fora', /\bfast food\b.*\brestaurant\b|\brestaurant\b.*\bfast food\b/], ['origem', 'lanchonete', /\bfast food\b/], ['origem', 'restaurante', /\brestaurant\b/], ['origem', 'precozido', /\bpre cooked\b/], ['origem', 'industrial', /\bready to (heat|eat)\b|\bprepackaged\b|\bfrom (a )?(dry )?mix\b/], ['origem', 'caseiro', /\bhome recipe\b|\bhomemade\b|\bfrom recipe\b|\bmade from home\b/], ['origem', 'lata', /\bfrom canned\b/], ['origem', 'congelado', /\bfrom frozen\b/], ['origem', 'fresco', /\bfrom fresh\b/], ['origem', 'cru', /\bfrom raw\b/]
];
const FT_PT_RULES = [
  ['cob', 'retirado', /\bempan\w* (retirad|removid)\w*/], ['cob', 'sem', /\bsem (empanamento|empanar|cobertura)\b/], ['cob', 'milanesa', /\bmilanesa\b/], ['cob', 'empanado', /\bempanad[oa]s?\b/], ['cob', 'enfarinhado', /\benfarinhad[oa]s?\b/],
  ['preparo', 'refogado', /\brefogad[oa]s?\b/], ['preparo', 'frito', /\bfrit[oa]s?\b/], ['preparo', 'ensopado', /\bensopad[oa]s?\b/], ['preparo', 'braseado', /\bbrasead[oa]s?\b/], ['preparo', 'assado', /\bassad[oa]s?\b|\bao forno\b/], ['preparo', 'grelhado', /\bgrelhad[oa]s?\b/], ['preparo', 'vapor', /\bvapor\b/], ['preparo', 'cozido', /\bcozid[oa]s?\b/], ['preparo', 'torrado', /\btorrad[oa]s?\b/], ['preparo', 'defumado', /\bdefumad[oa]s?\b/], ['preparo', 'mexido', /\bmexid[oa]s?\b/], ['preparo', 'omelete', /\bomelete\b/], ['preparo', 'cru', /\bcrus?\b|\bcruas?\b/],
  ['comp', 'semmolho', /\bsem molho\b/], ['comp', 'molho', /\b(com|ao) molho\b/], ['comp', 'recheado', /\brechead[oa]s?\b/], ['comp', 'gratinado', /\bgratinad[oa]s?\b/], ['comp', 'marinado', /\bmarinad[oa]s?\b/],
  ['pele', 'sem', /\bsem pele\b/], ['pele', 'com', /\bcom pele\b/], ['osso', 'sem', /\bsem osso\b|\bdesossad[oa]\b/], ['osso', 'com', /\bcom osso\b/], ['gordura', 'sem', /\bsem gordura\b/], ['gordura', 'com', /\bcom gordura\b/],
  ['forma', 'po', /\bpo\b/], ['forma', 'seco', /\b(charque|seca)\b/], ['forma', 'condensado', /\bcondensad[oa]\b/], ['forma', 'lata', /\benlatad[oa]s?\b|\bconserva\b|\blata\b/], ['forma', 'congelado', /\bcongelad[oa]s?\b/],
  ['sal', 'sem', /\bsem sal\b/], ['sal', 'com', /\bcom sal\b|\bsalgad[oa]s?\b/], ['acucar', 'sem', /\bsem acucar\b/], ['acucar', 'com', /\bcom acucar\b|\badocad[oa]\b/]
];
const FT_CORTE_EN = { frango: [['peito', /\bbreast\b/], ['perna', /\bleg\b/], ['sobrecoxa', /\bthigh\b/], ['coxa', /\bdrumstick\b/], ['asa', /\bwings?\b/], ['figado', /\bliver\b/], ['coracao', /\bheart\b/], ['moela', /\bgizzard\b/], ['pe', /\bfeet\b/], ['pescoco', /\bneck\b(?<!and neck)/], ['dorso', /\bback\b/], ['moida', /\bground\b/], ['pele', /^chicken (?!.*\bmeat\b)[a-z ]*?skin\b(?! (not )?eaten)(?! coating)/]] };
const FT_CORTE_BOI = [['moida', /\bground\b/], ['presunto', /\bcured ham\b/], ['figado', /\bliver\b/], ['lingua', /\btongue\b/], ['coracao', /\bheart\b/], ['rim', /\bkidneys?\b/], ['file', /\btenderloin\b/], ['costela', /\bribs?\b(?! eye)/]];
const FT_PEIXE = { salmon: 'salmao', tuna: 'atum', sardine: 'sardinha', cod: 'bacalhau', tilapia: 'tilapia', whiting: 'merluza', trout: 'truta', mackerel: 'cavala', herring: 'arenque', catfish: 'bagre' };
const FT_TIPO_PT = [['integral', /\bintegral\b/], ['parboilizado', /\bparboilizad[oa]\b/], ['selvagem', /\bselvagem\b/], ['semi', /\bsemi ?desnatad[oa]\b/], ['desnatado', /\bdesnatad[oa]\b/], ['carioca', /\bcarioca\b/], ['preto', /\bpreto\b/], ['fradinho', /\bfradinho\b/], ['corda', /\bcorda\b/], ['frances', /\bfrances\b/], ['forma', /\bforma\b/], ['salmao', /\bsalmao\b/], ['atum', /\batum\b/], ['sardinha', /\bsardinha\b/], ['bacalhau', /\bbacalhau\b/], ['tilapia', /\btilapia\b/], ['merluza', /\bmerluza\b/], ['codorna', /\bcodorna\b/], ['mussarela', /\b(mu[cz]+arela|mozarela|mussarela)\b/], ['minas', /\bminas\b/], ['parmesao', /\bparmesao\b/], ['prato', /\bprato\b/], ['ricota', /\bricota\b/], ['requeijao', /\brequeijao\b/], ['inglesa', /\binglesa\b/], ['branco', /\b(tipo [12]|branco)\b/]];
const FT_CORTE_PT = [['sobrecoxa', /\bsobrecoxa\b/], ['peito', /\bpeito\b/], ['coxa', /\bcoxa\b/], ['asa', /\basa\b/], ['figado', /\bfigado\b/], ['coracao', /\bcoracao\b/], ['moela', /\bmoela\b/], ['moida', /\bmoid[oa]\b/], ['file', /\bfile min?g?non\b/], ['bucho', /\bbucho\b/], ['acem', /\bacem\b/], ['patinho', /\bpatinho\b/], ['capacontra', /\bcapa de contra ?file\b/], ['contrafile', /\bcontra ?file\b/], ['coxao-mole', /\bcoxao mole\b/], ['coxao-duro', /\bcoxao duro\b/], ['lagarto', /\blagarto\b/], ['maminha', /\bmaminha\b/], ['picanha', /\bpicanha\b/], ['miolo', /\bmiolo de alcatra\b/], ['alcatra', /\balcatra\b/], ['cupim', /\bcupim\b/], ['fraldinha', /\bfraldinha\b/], ['musculo', /\bmusculo\b/], ['paleta', /\bpaleta\b/], ['costela', /\bcostela\b/], ['lingua', /\blingua\b/], ['lombo', /\blombo\b/], ['pernil', /\bpernil\b/], ['bisteca', /\bbisteca\b/], ['clara', /\bclara\b/], ['gema', /\bgema\b/]];
const ftFirst = (rules, t) => (rules.find(r => r[1].test(t)) || [])[0];
function ftApply(c, rules, t) { rules.forEach(([d, v, re]) => { if (c[d] === undefined && re.test(t)) c[d] = v; }); }

/* pratos compostos e descrições que não permitem afirmar uma única identidade */
const FT_PRATO_EN = /\b(salads?|sandwich(es)?|soups?|stew(?!ed)|casserole|burritos?|tacos?|pizza|lasagna|ravioli|tortellini|dinner|frozen meal|school lunch|chow mein|chop suey|quesadilla|enchilada|fajitas?|gumbo|risotto|sushi|tamale|egg roll|manicotti|succotash|bowl|shells|lo mein|stroganoff|hash)\b/;
const FT_PRATO_PT = /^(salada|sopa de|estrogonofe|lasanha|feijoada|baiao|risoto|vatapa|manicoba|barreado|tabule|yakisoba|escondidinho|virado|tutu|bobo|moqueca|charuto|arroz (de leite|carreteiro)|feijao tropeiro|pizza|sanduiche)\b/;
const FT_ACOMP_PT = /\b(com|e) (arroz|feijao|batata|macarrao|farofa|polenta|mandioca|nhoque)\b/;
const ftHeadEn = d => String(d || '').split(',')[0].trim().toLowerCase().replace(/[()]/g, '');
const FT_NAO_PRATO = /^(jams and preserves|shortening|soy sauce|taco shells|tostada shells|wonton wrappers|nutritional supplement|cheese puffs|peanut butter with omega)|dinner rolls?\b|goldfish/i;
const ftCompEn = d => { if (FT_NAO_PRATO.test(d)) return false; const h = ftHeadEn(d); return FT_PRATO_EN.test(String(d).toLowerCase().replace(/salad (dressing|or)\b|for salads/g, ' ')) || / with | and (?!\/or)/.test(' ' + h.replace(/half and half|and\/or/g, ' ') + ' '); };
const ftAmbEn = d => / or /.test(' ' + ftHeadEn(d).split(' with ')[0] + ' ') && !/hazelnuts or filberts|omelet or scrambled|tenders or strips|light or dark meat|^egg white omelet|lamb or mutton|macaroni or (pasta|noodles)|chipped or dried/i.test(d); /* sinônimos do mesmo alimento não são dúvida */

/* texto em português (TACO, nativos, pessoais): o alimento principal tem de abrir o nome */
function ftParsePt(text) {
  const t = ftNm(text).replace(/\bpeito de (frango|peru)\b/, '$1 peito').replace(/\b(sobrecoxa|coxa|asa|figado|coracao|file) de (frango|peru)\b/, '$2 $1');
  const hit = FT_PT.find(([w]) => t === w || t.startsWith(w + ' ')); if (!hit) return null;
  if (/^arroz doce\b/.test(t) || FT_PRATO_PT.test(t) || FT_ACOMP_PT.test(t)) return null;
  const a = hit[1], rest = t.slice(hit[0].length), c = {};
  if (a === 'coco' && /^ (agua|leite|doce|oleo|farinha)\b/.test(rest)) return null;
  if (a === 'cafe' && /\bleite\b/.test(rest)) return null;
  if (!FT_CARNE.has(a) && /^ (queijo|farofa|farinha|amido|mistura)\b/.test(rest)) return null;
  /* outro alimento que só começa com o mesmo nome (leite de coco, almôndegas de carne) fica sem alimento principal */
  if (a === 'leite' && /\b(coco|fermentado|achocolatado|cabra|condensado)\b/.test(rest)) return null;
  if (/\b(almondegas?|linguica|hamburguer|empanada de|croquete)\b/.test(rest)) return null;
  ftApply(c, FT_PT_RULES, rest);
  const co = (FT_CARNE.has(a) || a === 'ovo') && ftFirst(FT_CORTE_PT, a === 'carne-bovina' ? t : rest); if (co) c.corte = co;
  if (!FT_CARNE.has(a) || a === 'peixe') { const tp = FT_ESP[hit[0]] || ftFirst(FT_TIPO_PT, hit[0] === 'feijao de corda' ? t : rest); if (tp) c.tipo = tp; }
  if (hit[0] === 'omelete') c.preparo = 'omelete';
  return { a, c };
}
/* descrição original da USDA */
function ftParseEn(desc) {
  const seg = String(desc || '').split(',').map(s => s.trim().toLowerCase()), head = seg[0].replace(/[()]/g, '').replace(/-/g, ' ');
  const seg1 = (seg[1] || '').replace(/-/g, ' ');
  let a = FT_EN[head + '>' + seg1] || FT_EN[head]; if (!a) return null;
  const t = ftNm(desc), c = {};
  /* mesmo primeiro nome, outro alimento */
  if ((FT_CARNE.has(a) || ['linguica', 'presunto', 'bacon', 'salsicha', 'salame', 'mortadela', 'almondega', 'queijo', 'vieira', 'vongole', 'ostra'].includes(a)) && /\b(meatless|meat substitute|imitation|vegetarian|surimi|analog)\b/.test(t)) return null;
  if (head === 'beans' && /\b(snap|green|string)\b/.test(t)) a = 'vagem';
  if (head === 'squash') { if (/\bzucchini\b/.test(t)) a = 'abobrinha'; else if (/\bsummer\b/.test(t)) return null; }
  if ((a === 'creme-leite' && /\b(sour|whipped|substitute|half and half|cheese|puff|of)\b/.test(t)) || (a === 'pimentao' && /\b(hot|chili|chile|jalapeno|banana|pepperoncini|serrano)\b/.test(t)) || (a === 'batata' && /\bchips\b|\bsticks\b/.test(t)) || (a === 'leite' && /\b(malted|shakes?|dessert)\b/.test(t))) return null;
  if (/\bstuffing\b|\bcondensed\b/.test(t) && (a === 'pao' || a === 'leite')) return null;
  ftApply(c, FT_EN_RULES, t);
  /* "coated" sozinho não diz que é empanado: só conta junto de um preparo e quando não é cobertura doce */
  let duvida = false;
  if (c.cob === undefined && /\bcoated\b/.test(t)) { if (/\b(fried|baked|broiled|grilled|roasted)\b/.test(t) && !/\b(sugar|chocolate|yogurt|candy|honey|fudge|frosting) coated\b/.test(t)) c.cob = 'empanado'; else duvida = true; }
  /* "assado ou grelhado": a fonte não diz qual dos dois */
  if (/\b(scrambled|fried|baked|broiled|grilled|roasted|boiled|steamed|braised|stewed) or (pan )?(scrambled|fried|baked|broiled|grilled|roasted|boiled|steamed|braised|stewed)\b|\bomelet or scrambled\b|\bfrench fried\b.*\boven heated\b/.test(t)) { delete c.preparo; duvida = true; }
  if (a === 'frango') { const co = ftFirst(FT_CORTE_EN.frango, t); if (co) c.corte = co; if (/\btenders\b|\bstrips\b/.test(head)) c.corte = 'iscas'; }
  else if (a === 'peru') { const co = ftFirst(FT_CORTE_EN.frango, t); if (co && co !== 'pele') c.corte = co; }
  else if (a === 'carne-bovina' || a === 'carne-suina') { const co = ftFirst(FT_CORTE_BOI, t); if (co) c.corte = co; }
  if (a === 'peixe') { const k = Object.keys(FT_PEIXE).find(x => new RegExp('^fish ' + x + '\\b').test(t)); if (k) c.tipo = FT_PEIXE[k]; }
  if (a === 'arroz') { const tp = /\bbrown and wild\b|\bwhite and wild\b|\band brown\b/.test(t) ? null : /\bbrown\b/.test(t) ? 'integral' : /\bwild\b/.test(t) ? 'selvagem' : /\bparboiled\b/.test(t) ? 'parboilizado' : /\bwhite\b/.test(t) ? 'branco' : null; if (tp) c.tipo = tp; }
  if (a === 'leite' && /\bdry (whole|nonfat|skim)\b/.test(t)) c.forma = 'po';
  if (a === 'leite') { const tp = /\blactose free\b/.test(t) ? 'lactose-zero' : /\breduced fat\b|\b2%|\blowfat\b|\blow fat\b|\b1%/.test(t) ? 'semi' : /\bnonfat\b|\bskim\b|\bfat free\b/.test(t) ? 'desnatado' : /\bwhole\b/.test(t) ? 'integral' : null; if (tp) c.tipo = tp; if (/\bchocolate\b|\bbuttermilk\b|\bhuman\b|\bgoat\b|\bsheep\b|\bimitation\b|\bshake\b|\bindian buffalo\b/.test(t)) return null; }
  if (a === 'ovo') { if (/\bwhite\b/.test(t) && !/\byolk\b/.test(t)) c.corte = 'clara'; else if (/\byolk\b/.test(t)) c.corte = 'gema'; else if (/\bwhole\b/.test(t)) c.corte = 'inteiro'; if (/\bquail\b/.test(t)) c.tipo = 'codorna'; }
  if (a === 'queijo') { const m = t.match(/\b(mozzarella|cheddar|parmesan|ricotta|cottage|swiss)\b/); if (m) c.tipo = { mozzarella: 'mussarela', parmesan: 'parmesao', ricotta: 'ricota', swiss: 'suico' }[m[1]] || m[1]; }
  if (c.preparo === 'ensopado' && !FT_CARNE.has(a)) c.preparo = 'cozido'; /* fruta ou legume "stewed" é cozido, não ensopado */
  /* "cooked" sozinho só diz "cozido" em grãos, massas e legumes; em carnes e ovos o método fica desconhecido */
  if (!c.preparo && FT_GRAO.has(a) && /\bcooked\b/.test(t) && !/pre cooked|\bns as to cooking\b/.test(t)) c.preparo = 'cozido';
  if (/\bns as to cooking method\b/.test(t)) delete c.preparo;
  if ((['soja', 'amendoim'].includes(a) || (/^(nuts|seeds)$/.test(head) && !['castanha-portuguesa', 'coco'].includes(a))) && c.preparo === 'assado') c.preparo = 'torrado';
  if (c.preparo === 'cru' && /\b(pre|fully) cooked\b/.test(t)) delete c.preparo; /* pré-cozido não é cru */
  if (/\bboiled and steamed\b/.test(t)) c.preparo = 'cozido';
  return duvida ? { a, c, duvida } : { a, c };
}
/* registro do catálogo ({ds, desc, name}) ou alimento da biblioteca ({name}) -> {a, c, rev} ; rev = motivo para revisão */
function ftParse(r) {
  if (!r) return { a: null, c: {}, st: 'nao', rev: 'sem-dados' };
  const usda = /^usda/.test(r.ds || ''), taco = r.ds === 'taco';
  const text = usda ? r.desc || r.on || '' : taco ? String(r.desc || r.name).replace(/^Carne, bovina/i, 'Carne bovina').replace(/^Leite, de vaca/i, 'Leite') : r.name;
  const tn = ftNm(text), composto = usda ? ftCompEn(text) : FT_PRATO_PT.test(tn) || FT_ACOMP_PT.test(tn), ambiguo = usda && ftAmbEn(text);
  const p = usda ? ftParseEn(text) : ftParsePt(text);
  if (!p) { const st = ambiguo ? 'ambiguo' : composto ? 'composto' : 'nao'; return { a: null, c: {}, st, rev: st === 'nao' ? 'alimento' : st }; }
  const { duvida, ...x } = p, t = ftNm(usda ? text : r.desc || r.name);
  const rev = FT_CARNE.has(x.a) && !x.c.preparo ? 'preparo' : (/\bns as to\b|\bnfs\b/.test(t) ? 'fonte-imprecisa' : '');
  const st = ambiguo ? 'ambiguo' : composto || ['legumes', 'carnes', 'feijao'].includes(x.c.comp) ? 'composto' : duvida || rev ? 'parcial' : 'seguro';
  return rev || duvida ? { ...x, st, rev: rev || 'ambiguidade' } : { ...x, st };
}
/* três estados de uma característica: a fonte não informa | diz que não há | diz que foi removida | informa o valor */
const ftState = (p, d) => p.c[d] === undefined ? 'desconhecido' : p.c[d] === 'sem' ? 'inexistente' : p.c[d] === 'retirado' ? 'removido' : 'informado';
/* apresentação do nome em português (o nome gravado não muda) */
const ftShow = n => String(n || '').replace(/empanado retirado/gi, 'empanamento removido').replace(/de lanchonete ou restaurante/gi, 'de restaurante ou fast-food').replace(/brasead([oa]s?)\b/gi, 'cozid$1 lentamente').replace(/ \((salt pork|half and half)\)/gi, '');
/* busca digitada: só vale quando TODAS as palavras foram entendidas (senão fica só a busca por texto) */
function ftQuery(q) {
  const t = ftNm(q), p = ftParsePt(t); if (!p) return null;
  let rest = ' ' + t.replace(/\bpeito de (frango|peru)\b/, '$1 peito').replace(/\b(sobrecoxa|coxa|asa|figado|coracao|file) de (frango|peru)\b/, '$2 $1') + ' ';
  const hit = FT_PT.find(([w]) => rest.startsWith(' ' + w + ' ')); rest = rest.slice(hit[0].length + 1);
  FT_PT_RULES.concat(FT_CORTE_PT.map(x => [0, 0, x[1]]), FT_TIPO_PT.map(x => [0, 0, x[1]])).forEach(r => { rest = rest.replace(r[2], ' '); });
  return rest.replace(/\b(de|do|da|com|sem|a|ao|em|no|na|e)\b/g, ' ').trim() ? null : p;
}
const ftLabelA = a => (FT_A[a] || [''])[0];
const ftLabel = (d, v, a) => d === 'preparo' && v === 'poche' && a === 'ovo' ? 'Poché' : (FT_LBL[d] || {})[v] || v;
/* rótulo composto só do vocabulário controlado */
function ftTitle(p) {
  const c = p.c || {}; let a = ftLabelA(p.a);
  if (c.corte && (p.a === 'frango' || p.a === 'peru') && !['moida', 'iscas', 'pele', 'inteiro'].includes(c.corte)) a = `${ftLabel('corte', c.corte)} de ${a.toLowerCase()}`;
  return [a].concat(FT_DIMS.map(([d]) => d).filter(d => c[d] && !(d === 'corte' && a.includes(' de '))).map(d => ftLabel(d, c[d], p.a))).join(' · ');
}
/* filtro e opções: '?' = a fonte não informa (nunca é tratado como "sem"; existe só por dentro, não vira etiqueta) */
const ftVal = (p, d) => p.c[d] || '?';
const ftMatch = (p, a, sel) => p.a === a && Object.keys(sel).every(d => !sel[d] || ftVal(p, d) === sel[d]);
function ftFacets(parsed, a, sel) {
  return FT_DIMS.map(([d, q]) => {
    const others = { ...sel }; delete others[d]; const n = new Map();
    parsed.forEach(p => { if (ftMatch(p, a, others)) n.set(ftVal(p, d), (n.get(ftVal(p, d)) || 0) + 1); });
    if (sel[d] && !n.has(sel[d])) n.set(sel[d], 0);
    const known = [...n.keys()].filter(v => v !== '?');
    if (!sel[d] && !(known.length && n.size > 1)) return null; /* nada a diferenciar: não pergunta */
    const order = Object.keys(FT_LBL[d]);
    const opts = known.sort((x, y) => order.indexOf(x) - order.indexOf(y)).map(v => ({ v, label: ftLabel(d, v, a), n: n.get(v), on: sel[d] === v }));
    return { d, q, opts };
  }).filter(Boolean);
}
if (typeof module !== 'undefined') module.exports = { FT_VER, FT_A, FT_DIMS, FT_LBL, ftParse, ftParseEn, ftParsePt, ftQuery, ftTitle, ftLabel, ftLabelA, ftMatch, ftFacets, ftVal, ftState, ftShow };
