/* ================= Biblioteca inteligente de alimentos, etapa 4: normalização central dos nomes (lógica pura, sem tela e sem banco) =================
   FONTE ÚNICA DE VERDADE dos nomes apresentados ao usuário. Roda no app (escopo global), no script de catálogo e nos testes (module.exports).
   O que faz: corrige a escrita em português do Brasil (capitalização, espaços, pontuação, acentos, hífens), traduz nomes em inglês (TACO já é português; USDA é inglês)
   e gera uma chave de comparação para evitar duplicados. O nome original NUNCA é perdido: fica em "on" (catálogo/alimento local) ou em src.item (cópias do catálogo).
   Tradução só é aplicada quando TODAS as palavras são conhecidas e a estrutura é simples; na dúvida o nome original é preservado e o registro marcado para revisão ("nr").
   Nada aqui toca valores nutricionais, porções, ids, favoritos, refeições ou histórico: só o texto do nome. */
/* ---------- dicionário EN → PT-BR (tipos: m/f substantivo, a adjetivo, s estado de preparo, v adjetivo invariável, c conector, p nome próprio/marca preservado, x ignorar) ---------- */
const FN_DICT_TXT = `
beef=carne bovina:f;pork=carne de porco:f;lamb=carne de cordeiro:f;veal=carne de vitela:f;mutton=carne de carneiro:f;venison=carne de veado:f;goat=carne de cabra:f;rabbit=coelho:m;bison=carne de bisão:f;buffalo=búfalo:m;elk=carne de alce:f;deer=veado:m;ostrich=avestruz:f;emu=ema:f;duck=pato:m;duckling=patinho:m;goose=ganso:m;quail=codorna:f;pheasant=faisão:m;turkey=peru:m;chicken=frango:m;hen=galinha:f;hens=galinha:f;capons=capão:m;squab=pombo:m;dove=pomba:f;
meat=carne:f;meats=carne:f;poultry=aves:f;game=caça:f;fish=peixe:m;seafood=frutos do mar:m;shellfish=marisco:m;crustaceans=crustáceo:m;mollusks=molusco:m;
egg=ovo:m;eggs=ovo:m;yolk=gema:f;omelet=omelete:f;
milk=leite:m;cream=creme de leite:m;butter=manteiga:f;cheese=queijo:m;yogurt=iogurte:m;buttermilk=leitelho:m;kefir=quefir:m;whey=soro de leite:m;lactose=lactose:f;custard=creme:m;pudding=pudim:m;eggnog=gemada:f;
rice=arroz:m;wheat=trigo:m;corn=milho:m;oat=aveia:f;oats=aveia:f;oatmeal=mingau de aveia:m;barley=cevada:f;rye=centeio:m;buckwheat=trigo-sarraceno:m;quinoa=quinoa:f;millet=painço:m;sorghum=sorgo:m;spelt=espelta:f;bulgur=trigo bulgur:m;couscous=cuscuz:m;semolina=semolina:f;cornmeal=fubá:m;cornstarch=amido de milho:m;starch=amido:m;flour=farinha:f;bran=farelo:m;germ=gérmen:m;grits=canjica:f;groats=grão:m;amaranth=amaranto:m;tapioca=tapioca:f;cassava=mandioca:f;
bread=pão:m;bun=pão:m;buns=pão:m;roll=pãozinho:m;rolls=pãozinho:m;toast=torrada:f;bagel=bagel:m;bagels=bagel:m;tortilla=tortilha:f;tortillas=tortilha:f;pita=pão sírio:m;croissant=croissant:m;croissants=croissant:m;muffin=muffin:m;muffins=muffin:m;biscuit=biscoito:m;biscuits=biscoito:m;cracker=biscoito salgado:m;crackers=biscoito salgado:m;cookie=biscoito:m;cookies=biscoito:m;cake=bolo:m;cakes=bolo:m;pie=torta:f;pies=torta:f;pastry=massa folhada:f;pastries=massa folhada:f;pancake=panqueca:f;pancakes=panqueca:f;waffle=waffle:m;waffles=waffle:m;doughnut=rosquinha:f;doughnuts=rosquinha:f;brownies=brownie:m;pretzels=pretzel:m;pretzel=pretzel:m;breadsticks=palito de pão:m;cornbread=pão de milho:m;stuffing=recheio:m;dough=massa:f;batter=massa líquida:f;crust=massa de torta:f;
pasta=macarrão:m;spaghetti=espaguete:m;macaroni=macarrão:m;noodles=macarrão:m;noodle=macarrão:m;lasagna=lasanha:f;ravioli=ravióli:m;tortellini=tortellini:m;gnocchi=nhoque:m;ramen=lámen:m;
bean=feijão:m;beans=feijão:m;lentil=lentilha:f;lentils=lentilha:f;chickpeas=grão-de-bico:m;garbanzo=grão-de-bico:m;soybeans=soja:f;soybean=soja:f;soy=soja:f;soymilk=bebida de soja:f;tofu=tofu:m;pea=ervilha:f;peas=ervilha:f;cowpeas=feijão-fradinho:m;peanut=amendoim:m;peanuts=amendoim:m;edamame=edamame:m;
potato=batata:f;potatoes=batata:f;yam=inhame:m;taro=taioba:f;carrot=cenoura:f;carrots=cenoura:f;tomato=tomate:m;tomatoes=tomate:m;lettuce=alface:f;cabbage=repolho:m;broccoli=brócolis:m;cauliflower=couve-flor:f;spinach=espinafre:m;kale=couve:f;onion=cebola:f;onions=cebola:f;garlic=alho:m;pepper=pimenta:f;peppers=pimentão:m;cucumber=pepino:m;zucchini=abobrinha:f;squash=abóbora:f;pumpkin=abóbora:f;eggplant=berinjela:f;celery=aipo:m;beet=beterraba:f;beets=beterraba:f;radish=rabanete:m;radishes=rabanete:m;turnip=nabo:m;turnips=nabo:m;asparagus=aspargo:m;mushroom=cogumelo:m;mushrooms=cogumelo:m;okra=quiabo:m;artichokes=alcachofra:f;leek=alho-poró:m;leeks=alho-poró:m;parsnips=pastinaca:f;fennel=erva-doce:f;arugula=rúcula:f;watercress=agrião:m;chard=acelga:f;collards=couve:f;sprouts=broto:m;vegetables=legumes:m;vegetable=legume:m;greens=verdura:f;salad=salada:f;salads=salada:f;coleslaw=salada de repolho:f;kimchi=kimchi:m;sauerkraut=chucrute:m;pickles=picles:m;pickle=picles:m;olives=azeitona:f;avocado=abacate:m;avocados=abacate:m;jicama=jicama:f;rutabaga=rutabaga:f;rutabagas=rutabaga:f;cress=agrião:m;shallots=chalota:f;seaweed=alga:f;
apple=maçã:f;apples=maçã:f;banana=banana:f;bananas=banana:f;orange=laranja:f;oranges=laranja:f;lemon=limão-siciliano:m;lime=limão:m;grapefruit=toranja:f;grape=uva:f;grapes=uva:f;strawberry=morango:m;strawberries=morango:m;blueberry=mirtilo:m;blueberries=mirtilo:m;raspberry=framboesa:f;raspberries=framboesa:f;blackberry=amora:f;blackberries=amora:f;cranberry=cranberry:m;cranberries=cranberry:m;cherry=cereja:f;cherries=cereja:f;peach=pêssego:m;peaches=pêssego:m;pear=pera:f;pears=pera:f;plum=ameixa:f;plums=ameixa:f;prunes=ameixa seca:f;prune=ameixa seca:f;apricot=damasco:m;apricots=damasco:m;pineapple=abacaxi:m;mango=manga:f;papaya=mamão:m;melon=melão:m;melons=melão:m;watermelon=melancia:f;cantaloupe=melão-cantaloupe:m;kiwi=kiwi:m;kiwifruit=kiwi:m;pomegranate=romã:f;fig=figo:m;figs=figo:m;date=tâmara:f;dates=tâmara:f;raisin=uva-passa:f;raisins=uva-passa:f;coconut=coco:m;guava=goiaba:f;passion=maracujá:m;tamarind=tamarindo:m;persimmon=caqui:m;persimmons=caqui:m;tangerine=tangerina:f;tangerines=tangerina:f;mandarin=tangerina:f;plantain=banana-da-terra:f;plantains=banana-da-terra:f;fruit=fruta:f;fruits=fruta:f;currants=groselha:f;gooseberries=groselha:f;rhubarb=ruibarbo:m;lychee=lichia:f;
almond=amêndoa:f;almonds=amêndoa:f;walnut=noz:f;walnuts=noz:f;pecan=noz-pecã:f;pecans=noz-pecã:f;cashew=castanha-de-caju:f;hazelnut=avelã:f;hazelnuts=avelã:f;filberts=avelã:f;pistachio=pistache:m;macadamia=macadâmia:f;chestnuts=castanha:f;nuts=oleaginosas:f;nut=oleaginosa:f;seeds=semente:f;seed=semente:f;sesame=gergelim:m;sunflower=girassol:m;flaxseed=linhaça:f;chia=chia:f;poppy=papoula:f;tahini=pasta de gergelim:f;
oil=óleo:m;oils=óleo:m;olive=azeite:m;shortening=gordura vegetal:f;margarine=margarina:f;lard=banha de porco:f;mayonnaise=maionese:f;dressing=molho para salada:m;sauce=molho:m;sauces=molho:m;gravy=molho de carne:m;ketchup=ketchup:m;mustard=mostarda:f;vinegar=vinagre:m;salsa=molho de tomate picante:m;pesto=pesto:m;marinade=marinada:f;broth=caldo:m;bouillon=caldo:m;stock=caldo:m;soup=sopa:f;stew=ensopado:m;chowder=sopa cremosa:f;gumbo=gumbo:m;chili=chili:m;curry=curry:m;
sugar=açúcar:m;sugars=açúcar:m;honey=mel:m;syrup=xarope:m;syrups=xarope:m;molasses=melaço:m;jam=geleia:f;jams=geleia:f;jelly=geleia:f;jellies=geleia:f;preserves=geleia:f;candy=bala:f;candies=bala:f;chocolate=chocolate:m;cocoa=cacau em pó:m;cacao=cacau:m;caramel=caramelo:m;fudge=fudge:m;frosting=cobertura:f;icing=glacê:m;marshmallow=marshmallow:m;marshmallows=marshmallow:m;gelatin=gelatina:f;sweetener=adoçante:m;sweeteners=adoçante:m;dessert=sobremesa:f;desserts=sobremesa:f;sorbet=sorvete de fruta:m;
juice=suco:m;juices=suco:m;beverage=bebida:f;beverages=bebida:f;drink=bebida:f;drinks=bebida:f;water=água:f;tea=chá:m;coffee=café:m;soda=refrigerante:m;beer=cerveja:f;wine=vinho:m;whiskey=uísque:m;vodka=vodca:f;rum=rum:m;gin=gim:m;lemonade=limonada:f;punch=ponche:m;smoothies=vitamina:f;shake=milk-shake:m;nectar=néctar:m;cola=refrigerante de cola:m;liqueur=licor:m;
salmon=salmão:m;tuna=atum:m;cod=bacalhau:m;shrimp=camarão:m;crab=caranguejo:m;lobster=lagosta:f;oyster=ostra:f;oysters=ostra:f;clam=marisco:m;clams=marisco:m;scallop=vieira:f;scallops=vieira:f;squid=lula:f;octopus=polvo:m;sardine=sardinha:f;sardines=sardinha:f;herring=arenque:m;mackerel=cavala:f;trout=truta:f;tilapia=tilápia:f;catfish=bagre:m;halibut=halibute:m;haddock=hadoque:m;flounder=linguado:m;bass=robalo:m;perch=perca:f;pike=lúcio:m;carp=carpa:f;eel=enguia:f;anchovy=anchova:f;swordfish=peixe-espada:m;shark=tubarão:m;snapper=pargo:m;pollock=escamudo:m;whiting=merluza:f;mullet=tainha:f;crayfish=lagostim:m;caviar=caviar:m;roe=ovas:f;surimi=kani:m;calamari=lula:f;
sausage=linguiça:f;sausages=linguiça:f;bacon=bacon:m;ham=presunto:m;salami=salame:m;bologna=mortadela:f;frankfurter=salsicha:f;frankfurters=salsicha:f;franks=salsicha:f;bratwurst=bratwurst:f;pastrami=pastrami:m;meatballs=almôndega:f;meatloaf=bolo de carne:m;patty=hambúrguer:m;patties=hambúrguer:m;hamburger=hambúrguer:m;kielbasa=kielbasa:f;lunchmeat=frios:m;luncheon=frios:m;jerky=carne seca:f;spareribs=costelinha:f;
cooked=cozido:s;raw=cru:s;boiled=cozido:s;fried=frito:s;roasted=assado:s;roast=assado:s;baked=assado:s;grilled=grelhado:s;broiled=grelhado:s;steamed=cozido no vapor:s;braised=braseado:s;stewed=ensopado:s;simmered=cozido em fogo baixo:s;sauteed=refogado:s;poached=pochê:s;smoked=defumado:s;cured=curado:s;canned=enlatado:s;frozen=congelado:s;fresh=fresco:a;dried=seco:s;dry=seco:a;dehydrated=desidratado:s;pickled=em conserva:v;salted=salgado:s;unsalted=sem sal:v;sweetened=adoçado:s;unsweetened=sem açúcar:v;toasted=tostado:s;breaded=empanado:s;battered=empanado:s;coated=empanado:s;stuffed=recheado:s;filled=recheado:s;mashed=amassado:s;scrambled=mexido:s;sliced=fatiado:s;chopped=picado:s;grated=ralado:s;shredded=desfiado:s;ground=moído:s;minced=picado:s;diced=em cubos:v;cubed=em cubos:v;peeled=descascado:s;unpeeled=com casca:v;drained=escorrido:s;rinsed=lavado:s;heated=aquecido:s;unheated=não aquecido:v;prepared=preparado:s;unprepared=não preparado:v;uncooked=não cozido:v;precooked=pré-cozido:s;reconstituted=reconstituído:s;concentrated=concentrado:s;concentrate=concentrado:s;condensed=condensado:s;evaporated=evaporado:s;powdered=em pó:v;powder=em pó:v;instant=instantâneo:a;refrigerated=refrigerado:s;pasteurized=pasteurizado:s;homogenized=homogeneizado:s;fortified=fortificado:s;enriched=enriquecido:s;unenriched=não enriquecido:s;bleached=branqueado:s;unbleached=não branqueado:s;sprouted=germinado:s;pickled=em conserva:v;glazed=glaceado:s;candied=cristalizado:s;iced=gelado:s;whipped=batido:s;creamed=cremoso:a;sulfured=sulfurado:s;microwaved=cozido no micro-ondas:v;rotisserie=assado em espeto:v;pan-fried=frito em frigideira:v;deep-fried=frito por imersão:v;stir-fried=frito mexendo:v;oven-roasted=assado no forno:v;
whole=integral:a;skim=desnatado:a;nonfat=desnatado:a;lowfat=com baixo teor de gordura:v;reduced=reduzido:a;light=light:v;lite=light:v;low=baixo:a;high=alto:a;free=livre:a;plain=natural:v;regular=comum:v;original=original:v;classic=clássico:a;natural=natural:v;organic=orgânico:a;
white=branco:a;brown=integral:a;black=preto:a;red=vermelho:a;green=verde:a;yellow=amarelo:a;purple=roxo:a;pink=rosa:v;dark=escuro:a;golden=dourado:a;blue=azul:v;
sweet=doce:a;sour=azedo:a;bitter=amargo:a;hot=quente:v;cold=frio:a;spicy=picante:v;mild=suave:v;salty=salgado:a;fat=gordura:f;lean=magro:a;fatty=gordo:a;thick=grosso:a;thin=fino:a;small=pequeno:a;large=grande:a;medium=médio:a;big=grande:a;long=comprido:a;short=curto:a;young=jovem:a;mature=maduro:a;ripe=maduro:a;overripe=muito maduro:v;hard=duro:a;soft=macio:a;firm=firme:a;tender=macio:a;crisp=crocante:a;crispy=crocante:a;creamy=cremoso:a;smooth=cremoso:a;chunky=com pedaços:v;moist=úmido:a;wild=selvagem:a;domesticated=domesticado:a;farmed=de criação:v;
long-grain=de grão longo:v;short-grain=de grão curto:v;medium-grain=de grão médio:v;parboiled=parboilizado:s;glutinous=glutinoso:a;self-rising=com fermento:v;all-purpose=para todos os fins:v;whole-wheat=integral:v;multigrain=multigrãos:v;gluten-free=sem glúten:v;fat-free=sem gordura:v;sugar-free=sem açúcar:v;low-fat=com baixo teor de gordura:v;non-fat=desnatado:v;low-sodium=com baixo teor de sódio:v;reduced-fat=com teor reduzido de gordura:v;
boneless=sem osso:v;bone-in=com osso:v;skinless=sem pele:v;lean-only=somente parte magra:v;trimmed=aparado:s;separable=separável:a;
and=e:c;or=ou:c;with=com:c;without=sem:c;in=em:c;no=sem:c;from=de:c;of=de:c;for=para:c;added=adicionado:a;to=para:c;as=como:c;by=por:c;on=em:c;
sodium=sódio:m;salt=sal:m;vitamin=vitamina:f;vitamins=vitaminas:f;calcium=cálcio:m;iron=ferro:m;protein=proteína:f;fiber=fibra:f;calorie=caloria:f;calories=caloria:f;cholesterol=colesterol:m;sugar=açúcar:m;water=água:f;
skin=pele:f;bone=osso:m;bones=osso:m;liver=fígado:m;kidney=rim:m;kidneys=rim:m;heart=coração:m;tongue=língua:f;tripe=bucho:m;brain=miolo:m;lungs=pulmão:m;spleen=baço:m;giblets=miúdos:m;gizzard=moela:f;tail=rabo:m;feet=pé:m;ears=orelha:f;fat=gordura:f;
breast=peito:m;thigh=sobrecoxa:f;thighs=sobrecoxa:f;drumstick=coxa:f;drumsticks=coxa:f;wing=asa:f;wings=asa:f;back=costas:f;leg=perna:f;legs=perna:f;neck=pescoço:m;
loin=lombo:m;ribs=costela:f;rib=costela:f;shoulder=paleta:f;chuck=acém:m;sirloin=alcatra:f;tenderloin=filé-mignon:m;brisket=peito:m;shank=músculo:m;flank=flanco:m;ribeye=ribeye:p;round=coxão:m;steak=bife:m;steaks=bife:m;chop=costeleta:f;chops=costeleta:f;rump=alcatra:f;oxtail=rabada:f;
choice=Choice:p;select=Select:p;prime=Prime:p;imported=importado:a;made=feito:s;mix=mistura:f;mixture=mistura:f;solids=sólidos:m;and/or=e/ou:c;leafy=folhoso:a;tomato-based=à base de tomate:v;soy-based=à base de soja:v;corn-based=à base de milho:v;wheat-based=à base de trigo:v;snacks=salgadinho:m;snack=salgadinho:m;type=tipo:m;australian=australiano:a;liquids=líquido:m;liquid=líquido:m;variety=variedade:f;varieties=variedade:f;mixed=misto:a;by-products=subproduto:m;eaten=consumido:s;vanilla=baunilha:f;french=francês:a;center=centro:m;alcoholic=alcoólico:a;non-alcoholic=sem álcool:v;nonalcoholic=sem álcool:v;other=outro:a;solution=solução:f;recipe=receita:f;cereals=cereal:m;cereal=cereal:m;spread=pasta para passar:f;food=alimento:m;foods=alimento:m;peel=casca:f;greek=grego:a;italian=italiano:a;style=estilo:m;filling=recheio:m;fillings=recheio:m;bottled=engarrafado:s;flavored=aromatizado:s;fluid=líquido:a;immature=imaturo:a;kernels=grão:m;kernel=grão:m;slice=fatia:f;cooking=para cozinhar:v;half=metade:f;flavor=sabor:m;flavors=sabor:m;blend=mistura:f;blends=mistura:f;leaves=folha:f;leaf=folha:f;bar=barra:f;bars=barra:f;meatless=sem carne:v;american=americano:a;chinese=chinês:a;mexican=mexicano:a;spanish=espanhol:a;japanese=japonês:a;korean=coreano:a;asian=asiático:a;oriental=oriental:v;european=europeu:a;english=inglês:a;irish=irlandês:a;swedish=sueco:a;dutch=holandês:a;canadian=canadense:v;cuban=cubano:a;hawaiian=havaiano:a;russian=russo:a;polish=polonês:a;hungarian=húngaro:a;salvadoran=salvadorenho:a;atlantic=do Atlântico:v;pacific=do Pacífico:v;northern=do norte:v;southern=do sul:v;carbonated=gaseificado:s;non-carbonated=sem gás:v;breakfast=café da manhã:m;flesh=polpa:f;cinnamon=canela:f;product=produto:m;products=produto:m;granola=granola:f;cocktail=coquetel:m;citrus=cítrico:a;puffed=inflado:s;topping=cobertura:f;toppings=cobertura:f;garden=de horta:v;quick=rápido:a;commercial=comercial:a;cheddar=cheddar:p;mozzarella=muçarela:p;parmesan=parmesão:p;muenster=Muenster:p;swiss=suíço:p;brie=Brie:p;camembert=Camembert:p;feta=feta:p;gouda=Gouda:p;edam=Edam:p;gruyere=Gruyère:p;limburger=Limburger:p;provolone=provolone:p;colby=Colby:p;roquefort=Roquefort:p;ricotta=ricota:p;cotija=cotija:p;paneer=paneer:p;fontina=fontina:p;asadero=asadero:p;queso=queijo:m;blue=azul:v;monterey=Monterey:p;jack=Jack:p;cottage=cottage:p;fresco=fresco:p;anejo=añejo:p;
mayonnaise-type=tipo maionese:v;prepared-from-recipe=preparado a partir de receita:v;pre-cooked=pré-cozido:s;precooked=pré-cozido:s;pan-broiled=grelhado em frigideira:v;pan-broil=grelhado em frigideira:v;pan-browned=dourado em frigideira:v;oven-heated=aquecido no forno:v;country-style=estilo caipira:v;lip-on=com a pele:v;grass-fed=alimentado com capim:v;margarine-like=tipo margarina:v;freeze-dried=liofilizado:s;sun-dried=seco ao sol:v;shelf-stable=de longa duração:v;ready-to-bake=pronto para assar:v;
tub=em pote:v;soft=macio:a;full=cheio:a;fully=totalmente:v;extra=extra:v;common=comum:v;standard=padrão:v;vegetarian=vegetariano:a;bakery=de padaria:v;cracked=quebrado:s;danish=dinamarquês:a;gram=grama:f;caught=pescado:s;extruded=extrusado:s;covered=coberto:s;baby=baby:v;seedless=sem sementes:v;seeded=com sementes:v;split=partido:s;special=especial:v;frosted=glaceado:s;shells=concha:f;shell=casca:f;defatted=desengordurado:s;farm=de criação:v;ice=gelo:m;lower=menor:a;products=produto:m;strips=tiras:f;strip=tira:f;king=king:v;new=novo:a;animal=animal:v;puffs=inflado:m;maple=de bordo:v;california=da Califórnia:v;pulp=polpa:f;removed=removido:s;winged=alado:a;silken=sedoso:a;slow=lento:a;malted=maltado:s;topped=coberto:s;tart=azedo:a;yeast=fermento:m;sourdough=de fermentação natural:v;soaked=de molho:v;canola=canola:f;uncoated=sem cobertura:v;extract=extrato:m;tropical=tropical:v;spray=em spray:v;unspecified=não especificado:v;higher=maior:a;eastern=do leste:v;external=externo:a;frying=para fritar:v;boiling=para ferver:v;roasting=para assar:v;baking=para assar:v;distilled=destilado:s;diluted=diluído:s;undiluted=não diluído:v;prepackaged=embalado:s;packaged=embalado:s;chilled=gelado:s;refined=refinado:s;granulated=granulado:s;stabilized=estabilizado:s;deboned=desossado:s;boned=desossado:s;sugared=açucarado:s;melted=derretido:s;pitted=sem caroço:v;formed=moldado:s;separated=separado:s;packed=embalado:s;flaked=em flocos:v;rolled=em flocos:v;pearled=perolado:a;lightly=levemente:v;
vienna=Viena:p;denver=Denver:p;boston=Boston:p;florida=Flórida:p;virginia=Virgínia:p;alaska=Alasca:p;valencia=Valência:p;england=Inglaterra:p;
yellowfin=de nadadeira amarela:v;sockeye=sockeye:p;coho=coho:p;chinook=chinook:p;pompano=pompano:m;croaker=corvina:f;abalone=abalone:m;pike=lúcio:m;sablefish=sablefish:p;sturgeon=esturjão:m;whitefish=peixe-branco:m;mahi=dourado:m;pollock=escamudo:m;
hummus=homus:m;tahini=pasta de gergelim:f;pimiento=pimentão vermelho:m;chorizo=chorizo:m;pepperoni=pepperoni:m;durum=durum:m;cannellini=feijão-cannellini:m;anjou=Anjou:p;tomatillos=tomatillo:m;napa=acelga napa:f;serrano=serrano:p;jalapeno=jalapeño:m;crimini=cogumelo cremini:m;portabella=cogumelo portobello:m;shiitake=cogumelo shiitake:m;
gourd=cabaça:f;cob=espiga:f;bulb=bulbo:m;shoots=broto:m;pods=vagem:f;leaf=folha:f;beets=beterraba:f;snowpeas=ervilha-torta:f;butternut=abóbora-cabotiá:f;acorn=abóbora-moranga:f;hubbard=abóbora hubbard:f;crookneck=abóbora crookneck:f;straightneck=abóbora straightneck:f;zucchini=abobrinha:f;ginger=gengibre:m;dill=endro:m;parsley=salsa:f;basil=manjericão:m;sage=sálvia:f;coriander=coentro:m;spice=especiaria:f;spices=especiaria:f;seasoning=tempero:m;seasoned=temperado:s;bay=louro:m;horseradish=raiz-forte:f;wasabi=wasabi:m;
dandelion=dente-de-leão:m;kohlrabi=couve-rábano:f;bamboo=bambu:m;breadfruit=fruta-pão:f;minestrone=minestrone:m;chicory=chicória:f;romaine=alface-romana:f;escarole=escarola:f;radicchio=radicchio:m;borage=borragem:f;cardoon=cardo:m;celeriac=aipo-rábano:m;chayote=chuchu:m;parsnips=pastinaca:f;salsify=salsifi:m;burdock=bardana:f;fennel=erva-doce:f;arrowroot=araruta:f;
applesauce=purê de maçã:m;mango=manga:f;starfruit=carambola:f;soursop=graviola:f;date=tâmara:f;mamey=mamey:m;acai=açaí:m;pina=abacaxi:m;colada=colada:f;lychee=lichia:f;maraschino=cereja em calda:f;marmalade=geleia de laranja:f;pectin=pectina:f;nougat=nugá:m;butterscotch=caramelo butterscotch:m;fructose=frutose:f;glucose=glicose:f;saccharin=sacarina:f;aspartame=aspartame:m;sucralose=sucralose:f;confection=confeito:m;
burrito=burrito:m;taco=taco:m;tacos=taco:m;quesadilla=quesadilla:f;enchilada=enchilada:f;tamale=tamale:m;nacho=nacho:m;fajita=fajita:f;pizza=pizza:f;sandwich=sanduíche:m;sandwiches=sanduíche:m;sushi=sushi:m;tempura=tempura:m;falafel=falafel:m;miso=missô:m;naan=pão naan:m;roti=roti:m;paratha=paratha:m;scone=scone:m;focaccia=focaccia:f;challah=pão challah:m;pumpernickel=pão pumpernickel:m;matzo=matzá:f;crepe=crepe:m;souffle=suflê:m;dumplings=bolinho cozido:m;dumpling=bolinho cozido:m;wonton=wonton:m;gnocchi=nhoque:m;manicotti=manicotti:m;eclair=bomba:f;croquette=croquete:m;paella=paella:f;biryani=biryani:m;congee=congee:m;pho=pho:m;caldo=caldo:m;sopa=sopa:f;salsa=molho de tomate picante:m;ranch=molho ranch:m;pesto=pesto:m;relish=conserva picante:f;
flan=flã:m;mousse=mousse:f;pudding=pudim:m;gelatin=gelatina:f;shortbread=biscoito amanteigado:m;wafer=wafer:m;wafers=wafer:m;granola=granola:f;graham=integral:v;saltines=biscoito água e sal:m;pretzels=pretzel:m;popcorn=pipoca:f;puff=bolinho folhado:m;
mein=macarrão frito:m;suey=refogado chinês:m;chow=refogado:m;
hummus=homus:m;salad=salada:f;sauerkraut=chucrute:m;bacon=bacon:m;bologna=mortadela:f;frankfurter=salsicha:f;pate=patê:m;sausage=linguiça:f;beerwurst=salsicha alemã:f;link=gomo:m;links=gomo:m;patty=hambúrguer:m;
sugar=açúcar:m;sugars=açúcar:m;sweetener=adoçante:m;syrup=xarope:m;honey=mel:m;tapioca=tapioca:f;meal=refeição:f;dinner=jantar:m;dish=prato:m;casserole=caçarola:f;bowl=tigela:f;entree=prato principal:m;bisque=bisque:f;stuffing=recheio:m;
cake-type=tipo bolo:v;cookie-type=tipo biscoito:v;pudding-type=tipo pudim:v;snack-type=tipo salgadinho:v;sandwich-type=tipo sanduíche:v;
whey=soro de leite:m;curd=coalhada:f;creamer=creme para café:m;nondairy=sem laticínios:v;non-dairy=sem laticínios:v;part-skim=parcialmente desnatado:v;
caffeine=cafeína:f;decaffeinated=descafeinado:s;brewed=preparado:s;instant=instantâneo:a;
usda=USDA:p;vitamin=vitamina:f;fortified=fortificado:s;
fries=frita:s;chips=chips:m;sticks=palito:m;stick=palito:m;nuggets=nugget:m;tots=bolinho de batata:m;scalloped=gratinado:s;gratin=gratinado:s;pinto=carioca:p;creme=creme:m;grain=grão:m;root=raiz:f;imitation=imitação:f;substitute=substituto:m;malt=malte:m;microwave=para micro-ondas:v;navy=branco:p;limas=feijão-de-lima:m;adzuki=azuki:p;broadbeans=fava:f;blackeyes=fradinho:p;crowder=fradinho:p;succotash=succotash:m;masa=massa de milho:f;barbecue=barbecue:p;berry=fruta vermelha:f;paste=pasta:f;puree=purê:m;granules=granulado:m;flakes=flocos:m;soft-serve=sorvete cremoso:m;twists=trança:f;dip=molho para mergulhar:m;crumb=farelo:m;hash=refogado de batata:m;loaf=pão:m;pizza=pizza:f;

`;
/* frases e expressões (aplicadas antes da tradução palavra a palavra; as mais longas primeiro) */
const FN_PHR_TXT = `
beans, snap=vagem:f;snap beans=vagem:f;green beans=vagem:f;string beans=vagem:f;sweet potato=batata-doce:f;sweet potatoes=batata-doce:f;french fries=batata frita:f;hash browns=batata rösti:f;hot dog=cachorro-quente:m;hot dogs=cachorro-quente:m;ice cream=sorvete:m;ice creams=sorvete:m;peanut butter=manteiga de amendoim:f;corn flakes=flocos de milho:m;cottage cheese=queijo cottage:m;cream cheese=cream cheese:m;sour cream=creme azedo:m;heavy cream=creme de leite fresco:m;whipped cream=chantilly:m;half and half=creme de leite com leite:m;brown sugar=açúcar mascavo:m;powdered sugar=açúcar de confeiteiro:m;confectioner's sugar=açúcar de confeiteiro:m;maple syrup=xarope de bordo:m;olive oil=azeite de oliva:m;vegetable oil=óleo vegetal:m;canola oil=óleo de canola:m;soybean oil=óleo de soja:m;corn oil=óleo de milho:m;sunflower oil=óleo de girassol:m;coconut oil=óleo de coco:m;palm oil=óleo de palma:m;sesame oil=óleo de gergelim:m;
bell peppers=pimentão:m;peppers, bell=pimentão:m;pepper, bell=pimentão:m;sweet pepper=pimentão:m;hot chili peppers=pimenta:f;chili pepper=pimenta:f;black pepper=pimenta-do-reino:f;brussels sprouts=couve-de-bruxelas:f;bok choy=acelga chinesa:f;pak-choi=acelga chinesa:f;pe-tsai=acelga chinesa:f;green onions=cebolinha:f;scallions=cebolinha:f;spring onions=cebolinha:f;chinese cabbage=acelga chinesa:f;red cabbage=repolho roxo:m;savoy cabbage=repolho crespo:m;butternut squash=abóbora-cabotiá:f;acorn squash=abóbora-moranga:f;summer squash=abobrinha:f;winter squash=abóbora:f;spaghetti squash=abóbora-espaguete:f;water chestnuts=castanha-d'água:f;bean sprouts=broto de feijão:m;alfalfa seeds=broto de alfafa:m;sweet corn=milho-verde:m;corn, sweet=milho-verde:m;sweet corn=milho-verde:m;popcorn=pipoca:f;
brazil nuts=castanha-do-pará:f;pine nuts=pinhão:m;sunflower seeds=semente de girassol:f;pumpkin seeds=semente de abóbora:f;sesame seeds=semente de gergelim:f;flax seeds=semente de linhaça:f;chia seeds=semente de chia:f;pea nuts=amendoim:m;
whole milk=leite integral:m;skim milk=leite desnatado:m;low fat milk=leite semidesnatado:m;nonfat milk=leite desnatado:m;chocolate milk=leite com chocolate:m;condensed milk=leite condensado:m;evaporated milk=leite evaporado:m;goat milk=leite de cabra:m;human milk=leite materno:m;coconut milk=leite de coco:m;soy milk=bebida de soja:f;almond milk=bebida de amêndoa:f;oat milk=bebida de aveia:f;rice milk=bebida de arroz:f;
whole grain=de grão integral:v;whole-grain=de grão integral:v;whole wheat=integral:v;all purpose=para todos os fins:v;white bread=pão branco:m;wheat bread=pão de trigo:m;rye bread=pão de centeio:m;french bread=pão francês:m;italian bread=pão italiano:m;pita bread=pão sírio:m;garlic bread=pão de alho:m;bread crumbs=farinha de rosca:f;breadcrumbs=farinha de rosca:f;english muffin=muffin inglês:m;
separable lean and fat=parte magra e gordura separáveis:v;separable lean only=somente parte magra separável:v;separable fat=gordura separável:v;lean and fat=parte magra e gordura:v;lean only=somente parte magra:v;meat only=somente carne:v;meat and skin=carne com pele:v;skin only=somente pele:v;with skin=com pele:v;without skin=sem pele:v;skin eaten=com pele:v;skin not eaten=sem pele:v;skinless=sem pele:v;bone-in=com osso:v;with bone=com osso:v;without bone=sem osso:v;all grades=todas as classificações:v;all varieties=todas as variedades:v;broilers or fryers=de corte:v;broilers=de corte:v;fryers=de corte:v;roasters=para assar:v;stewing=para ensopado:v;
no salt added=sem sal adicionado:v;without salt=sem sal:v;with salt=com sal:v;no sugar added=sem açúcar adicionado:v;added sugar=com açúcar adicionado:v;no added salt=sem sal adicionado:v;not further specified=não especificado:v;nfs=não especificado:v;ns as to=não especificado quanto a:v;ns=não especificado:v;not specified=não especificado:v;ready to eat=pronto para consumo:v;ready-to-eat=pronto para consumo:v;ready to serve=pronto para servir:v;ready-to-serve=pronto para servir:v;ready to drink=pronto para beber:v;ready-to-drink=pronto para beber:v;ready to heat=pronto para aquecer:v;ready-to-heat=pronto para aquecer:v;commercially prepared=industrializado:v;home prepared=caseiro:v;home-prepared=caseiro:v;homemade=caseiro:v;home recipe=receita caseira:v;restaurant=de restaurante:v;fast food=fast food:v;store-bought=comprado pronto:v;
extra virgin=extravirgem:v;extra lean=extra magro:v;extra large=extragrande:v;extra firm=extrafirme:v;extra light=extra leve:v;less sodium=com menos sódio:v;low sodium=com baixo teor de sódio:v;reduced sodium=com teor reduzido de sódio:v;reduced fat=com teor reduzido de gordura:v;low fat=com baixo teor de gordura:v;fat free=sem gordura:v;sugar free=sem açúcar:v;gluten free=sem glúten:v;lactose free=sem lactose:v;no fat=sem gordura:v;low calorie=de baixa caloria:v;diet=diet:v;
vitamin a=vitamina A:p;vitamin b=vitamina B:p;vitamin c=vitamina C:p;vitamin d=vitamina D:p;vitamin e=vitamina E:p;vitamin k=vitamina K:p;vitamin b-12=vitamina B12:p;vitamin b12=vitamina B12:p;ascorbic acid=ácido ascórbico:m;folic acid=ácido fólico:m;omega-3=ômega-3:p;calcium fortified=fortificado com cálcio:v;
new zealand=Nova Zelândia:p;puerto rican=porto-riquenho:v;puerto rican style=estilo porto-riquenho:v;chinese style=estilo chinês:v;mexican style=estilo mexicano:v;italian style=estilo italiano:v;southern style=estilo sulista:v;french style=estilo francês:v;greek style=estilo grego:v;american style=estilo americano:v;cajun style=estilo cajun:v;
top round=coxão mole:m;bottom round=coxão duro:m;eye of round=lagarto:m;round eye=lagarto:m;top sirloin=alcatra:f;top loin=contrafilé:m;strip steak=contrafilé:m;short loin=contrafilé:m;tri-tip=maminha:f;short ribs=costela:f;chuck eye=acém:m;flat half=ponta de peito:f;point half=ponta de peito:f;ground beef=carne moída:f;ground turkey=peru moído:m;ground pork=carne de porco moída:f;ground chicken=frango moído:m;pot roast=assado de panela:m;t-bone=T-bone:p;porterhouse=Porterhouse:p;filet mignon=filé-mignon:m;
orange juice=suco de laranja:m;apple juice=suco de maçã:m;grape juice=suco de uva:m;lemon juice=suco de limão:m;lime juice=suco de limão:m;tomato juice=suco de tomate:m;tomato sauce=molho de tomate:m;tomato paste=extrato de tomate:m;tomato puree=purê de tomate:m;soy sauce=molho shoyu:m;chicken broth=caldo de galinha:m;beef broth=caldo de carne:m;vegetable broth=caldo de legumes:m;
corn tortilla=tortilha de milho:f;flour tortilla=tortilha de trigo:f;corn chips=salgadinho de milho:m;potato chips=batata chips:f;tortilla chips=salgadinho de tortilha:m;rice cake=bolinho de arroz:m;rice cakes=bolinho de arroz:m;rice flour=farinha de arroz:f;wheat flour=farinha de trigo:f;corn flour=farinha de milho:f;oat bran=farelo de aveia:m;wheat bran=farelo de trigo:m;rolled oats=aveia em flocos:f;steel cut=cortada em aço:v;
chocolate chip=gotas de chocolate:f;chocolate chips=gotas de chocolate:f;milk chocolate=chocolate ao leite:m;dark chocolate=chocolate amargo:m;white chocolate=chocolate branco:m;sweet chocolate=chocolate meio amargo:m;baking chocolate=chocolate culinário:m;peanut butter cookie=biscoito de amendoim:m;oatmeal cookie=biscoito de aveia:m;sugar cookie=biscoito amanteigado:m;graham crackers=biscoito maisena:m;
green peas=ervilha verde:f;split peas=ervilha seca:f;black beans=feijão-preto:m;kidney beans=feijão-vermelho:m;lima beans=feijão-de-lima:m;navy beans=feijão-branco:m;white beans=feijão-branco:m;pinto beans=feijão-carioca:m;fava beans=fava:f;broad beans=fava:f;mung beans=feijão-mungo:m;adzuki beans=feijão-azuki:m;black-eyed peas=feijão-fradinho:m;blackeyed peas=feijão-fradinho:m;refried beans=feijão refrito:m;baked beans=feijão cozido ao molho:m;
egg white=clara de ovo:f;egg whites=clara de ovo:f;egg yolk=gema de ovo:f;egg yolks=gema de ovo:f;whole egg=ovo inteiro:m;egg substitute=substituto de ovo:m;
cheese, cottage=queijo cottage:m;cheese, cream=cream cheese:m;cheese, swiss=queijo suíço:m;cheese, parmesan=queijo parmesão:m;meat loaf=bolo de carne:m;meatloaf=bolo de carne:m;water pack=em água:v;heavy cream=creme de leite fresco:m;hot dogs=cachorro-quente:m;sweet corn=milho-verde:m;mixed vegetables=legumes variados:m;mixed nuts=oleaginosas variadas:f;
85% lean meat / 15% fat=85% magra e 15% de gordura:v;90% lean meat / 10% fat=90% magra e 10% de gordura:v;80% lean meat / 20% fat=80% magra e 20% de gordura:v;70% lean meat / 30% fat=70% magra e 30% de gordura:v;75% lean meat / 25% fat=75% magra e 25% de gordura:v;93% lean meat / 7% fat=93% magra e 7% de gordura:v;95% lean meat / 5% fat=95% magra e 5% de gordura:v;96% lean meat / 4% fat=96% magra e 4% de gordura:v;97% lean meat / 3% fat=97% magra e 3% de gordura:v;
milkfat=gordura do leite:f;milk fat=gordura do leite:f;
heavy syrup pack=em calda grossa:v;in heavy syrup=em calda grossa:v;heavy syrup=em calda grossa:v;extra heavy syrup=em calda extragrossa:v;light syrup pack=em calda leve:v;in light syrup=em calda leve:v;light syrup=em calda leve:v;juice pack=em suco:v;in juice=em suco:v;in water=em água:v;in oil=em óleo:v;in syrup=em calda:v;syrup pack=em calda:v;solids and liquids=sólidos e líquidos:v;drained solids=sólidos escorridos:v;dulce de leche=doce de leite:m;soft serve=sorvete cremoso:m;from concentrate=a partir de concentrado:v;from frozen concentrate=a partir de concentrado congelado:v;heat and serve=pronto para aquecer:v;reduced calorie=de baixa caloria:v;
salad dressing=molho para salada:m;from restaurant=de restaurante:v;fat added=com gordura adicionada:v;variety meats and by-products=miúdos e subprodutos:v;variety meats=miúdos:v;ns as to fat type=tipo de gordura não especificado:v;ns as to fat eaten=gordura consumida não especificada:v;ns as to fat=gordura não especificada:v;ns as to type=tipo não especificado:v;ns as to part=parte não especificada:v;ns as to form=forma não especificada:v;ns as to cooking method=método de preparo não especificado:v;ns as to type of fat=tipo de gordura não especificado:v;ns as to skin eaten=pele não especificada:v;game meat=carne de caça:f;
dark green=verde-escuro:a;dark-green=verde-escuro:a;
`;
const FN_LEX_TXT = 'abacate abacaxi abadejo abelha abiu abobora abobrinha acafrao acai acaraje acelga acem acerola achocolatado acucar agriao agua aguardente aipim aipo alcatra alface alfavaca alho almeirao almondegas amarela amarelo amargo ameixa amendoa amendoim americana amido ao apresuntado argentina arroz asa assada assado atemoia atkins atolada atum aurora aveia azeite azeitona babacu bacalhau baia baiana baiao banana barbas baroa barra barreado base batata bebida berinjela beterraba bico bife biologico biscoito bisteca bolinho bolo bolognesa bovina bovino branca branco brasil brasileira brocolis broto bucho cabeca cabotian cabra cacao cacau cafe caipira caja caju calda caldo camarao cana canjica canola capa capuccino caqui cara carambola caranguejo carioca carne carreteiro caruru casca cascao castanha catalonha cavalo cebola cebolinha cenoura centeio cereais cereal cerveja cevada cha chantilly charque charuto cheiro chicoria chips chocolate chuchu ciriguela clara cocada coco codorna coentro cola com concentrado condensado congelada congelado conserva contra coracao corda corimba corimbata corvina costela couve coxa coxao coxinha cozida cozido cozimento cracker cravo cream creme cremoso crespa cristal croquete cru crua cruas cupim cupuacu cura curau cuscuz cuxa da de dende desidratadas desnatado dietetico do dobradinha doce dois dourada drenada drenado duro em empada enlatada enlatado enriquecida envasado erva ervilha escabeche espinafre estrogonofe extra extrato farinha farofa fecula feijao fermentado fermento figado figo file flanco flocos flor fluido folha folhas forma formosa fradinho fraldinha frances frango fresca frescal fresco frita fritas frito fruta fuba fuji galego galinha gelatina geleia gema gergelim girassol glicose glucose gluten goiaba gordura grande grao graviola grelhada grelhado grosso guandu guarana haden hamburguer hidrogenado industrializada industrializado infantil infusao inglesa inhame instantaneo integral inteira inteiro interesterificado iogurte isotonica italia italiana jabuticaba jaca jalo jambo jamelao jilo jucara jurubeba kiwi lactea lagarto lambari laranja lasanha legumes leite lentilha levedura lima limao lingua linguica linhaca lipideos lisa lombo maca macarrao macauba maionese maisena mamao maminha mandioca manga manicoba manjericao manjuba manteiga mar maracuja margarina maria marmelada mascavo massa mate matinal maxixe meia meio mel melado melancia melao menina merluza mesocarpo mexerica milanesa milho minas mineiro mingau mingnon minutos miolo mistura mocoto moido mole moleque molho moranga morango mortadela mostarda mozarela murcote musculo nabo nanica natural nespera nhoque no nova noz oleo oliva omelete orelha ouro ovo ovos pacoca pacova paleta palmer palmito pamonha pao papaia para park parmesao pasta pastel pasteurizado patinho paulista pe peito pele pepino pequi pera pernil peru pescada pescadinha pescoco pessego petit picanha pilsen pimenta pimentao pinha pinhao pintado pipoca pitanga po polenta polpa polvilho ponca porco poro porquinho posta prata prato pre presunto preta preto pronto puba pupunha pure queijo queimado quiabo quibe quibebe quimico quindim rabanete rabo rajado rapadura recheado refinado refogada refogado refrigerante repolho requeijao ricota rio roma rosca rosinha roxa roxo rubi rucula sabor sabores sal salada salame salgada salgado salmao salpicao salsa sarapatel sardinha saute seca seleta sem semente serralha sete shoyu sobrecoxa soja soluvel sovado spray suco suisse tablete tabule tacaca tahiti taioba tamarindo tangerina tapioca temperada tempero terra tipo tofu tomate tommy tonica torrada torrado toucinho tradicional tremoco trigo tropeiro tucuma tucunare tucupi uht umbu uva vaca vagem valencia vapor variados vatapa vegetal verde vermelha vermelho virado virgem vitamina wafer williams xarope yakisoba zelandia';
/* ---------- tabelas auxiliares ---------- */
const FN_VER = 2; /* versão da normalização: muda quando as regras mudarem (permite reprocessar com segurança) */
const FN_ACR = new Set(['uht', 'usda', 'taco', 'dha', 'epa', 'iqf', 'dop', 'igp']);
const FN_NOACC = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
/* grafias digitadas sem acento ou com erro comum → forma correta (só palavras inequívocas) */
const FN_FIX = { maca: 'maçã', macas: 'maçãs', acucar: 'açúcar', feijao: 'feijão', feijoes: 'feijões', macarrao: 'macarrão', pao: 'pão', paes: 'pães', cafe: 'café', mamao: 'mamão', limao: 'limão', limoes: 'limões', cha: 'chá', agua: 'água', oleo: 'óleo', linguica: 'linguiça', brocolis: 'brócolis', abobora: 'abóbora', requeijao: 'requeijão', grao: 'grão', pure: 'purê', maracuja: 'maracujá', coracao: 'coração', figado: 'fígado', pessego: 'pêssego', melao: 'melão', amendoa: 'amêndoa', avela: 'avelã', acai: 'açaí', mussarela: 'muçarela', mucarela: 'muçarela', muzzarela: 'muçarela', mozarela: 'muçarela', mozzarela: 'muçarela', mozzarella: 'muçarela', parmesao: 'parmesão', camarao: 'camarão', salmao: 'salmão', tilapia: 'tilápia', pimentao: 'pimentão', hortela: 'hortelã', pacoca: 'paçoca', acaraje: 'acarajé', cupuacu: 'cupuaçu', sanduiche: 'sanduíche', hamburguer: 'hambúrguer', ravioli: 'ravióli', file: 'filé', cafeina: 'cafeína', proteina: 'proteína', calcio: 'cálcio', organico: 'orgânico', organica: 'orgânica', acucares: 'açúcares', refrigerente: 'refrigerante', beterrada: 'beterraba', tomatte: 'tomate' };
/* nomes próprios e variedades com grafia fixa */
const FN_PROPER = {}; 'Fuji Gala Angus Cheddar Brie Camembert Gouda Edam Gruyère Roquefort Emmental Gorgonzola Catupiry Nutella Tabasco Worcestershire Reggiano Chantilly Palmer Tommy Haden Kent Keitt Hass Bourbon Caesar Waldorf Wagyu Minas Cottage Choice Select Prime'.split(' ').forEach(w => { FN_PROPER[FN_NOACC(w)] = w; });
delete FN_PROPER.cottage; delete FN_PROPER.choice; delete FN_PROPER.select; delete FN_PROPER.prime; /* só preservados quando vêm do dicionário (graus USDA) */
/* compostos que levam hífen no português do Brasil */
const FN_HYPH = [
  [/\bbanana (prata|ma[cç]ã|nanica|ouro|da terra)\b/gi, (m, v) => 'banana-' + v.toLowerCase().replace(/ /g, '-')], [/\bbatata doce\b/gi, 'batata-doce'], [/\bcouve flor\b/gi, 'couve-flor'], [/\bgr[aã]o de bico\b/gi, 'grão-de-bico'],
  [/\bcastanha de caju\b/gi, 'castanha-de-caju'], [/\bcastanha do par[aá]\b/gi, 'castanha-do-pará'], [/\bmilho verde\b/gi, 'milho-verde'], [/\bfeij[aã]o (fradinho|preto|carioca|branco|verde|manteiga|de corda)\b/gi, (m, v) => 'feijão-' + v.toLowerCase().replace(/ /g, '-')],
  [/\bpimenta do reino\b/gi, 'pimenta-do-reino'], [/\bcana de a[cç][uú]car\b/gi, 'cana-de-açúcar'], [/\bcouve de bruxelas\b/gi, 'couve-de-bruxelas'], [/\berva doce\b/gi, 'erva-doce'], [/\berva mate\b/gi, 'erva-mate'], [/\buva passa\b/gi, 'uva-passa'],
  [/\bmaria mole\b/gi, 'maria-mole'], [/\balho por[oó]\b/gi, 'alho-poró'], [/\bcachorro quente\b/gi, 'cachorro-quente'], [/\bfil[eé] mignon\b/gi, 'filé-mignon']
];
const FN_ANI = { chicken: { de: 'frango' }, turkey: { de: 'peru' }, pork: { de: 'porco' }, beef: { adj: 'bovino' }, lamb: { de: 'cordeiro' }, veal: { de: 'vitela' }, duck: { de: 'pato' }, goose: { de: 'ganso' }, mutton: { de: 'carneiro' }, goat: { de: 'cabra' }, venison: { de: 'veado' }, bison: { de: 'bisão' }, rabbit: { de: 'coelho' }, quail: { de: 'codorna' } };
const FN_MOD = { 'carne de porco': 'porco', 'carne de cordeiro': 'cordeiro', 'carne de vitela': 'vitela', 'carne de carneiro': 'carneiro', 'carne de veado': 'veado', 'carne de cabra': 'cabra', 'carne de bisão': 'bisão', 'carne de alce': 'alce' };
const FN_CUT = new Set(['breast', 'thigh', 'thighs', 'drumstick', 'drumsticks', 'wing', 'wings', 'back', 'leg', 'legs', 'neck', 'loin', 'ribs', 'rib', 'shoulder', 'chuck', 'sirloin', 'tenderloin', 'brisket', 'shank', 'flank', 'ribeye', 'round', 'steak', 'steaks', 'chop', 'chops', 'rump', 'oxtail', 'liver', 'kidney', 'kidneys', 'heart', 'tongue', 'tripe', 'brain', 'tail', 'feet', 'ears', 'gizzard', 'giblets', 'top round', 'bottom round', 'eye of round', 'round eye', 'top sirloin', 'top loin', 'strip steak', 'short loin', 'tri-tip', 'short ribs', 'chuck eye', 'flat half', 'point half', 't-bone', 'porterhouse', 'filet mignon']);
const FN_D = new Map(), FN_PH = [];
function fnLoad(txt, phr) {
  String(txt).split(/;|\n/).forEach(e => {
    e = e.trim(); if (!e || e.charAt(0) === '/') return; const i = e.indexOf('='); if (i < 1) return;
    const k = e.slice(0, i).trim().toLowerCase(), r = e.slice(i + 1), j = r.lastIndexOf(':'); if (j < 0) return;
    const pt = r.slice(0, j).trim(), t = r.slice(j + 1).trim(), o = { pt, en: k };
    if (t === 'm' || t === 'f') { o.k = 'n'; o.g = t; } else o.k = t;
    if (phr) FN_PH.push({ k, o }); else FN_D.set(k, o);
  });
}
fnLoad(FN_DICT_TXT, false); fnLoad(FN_PHR_TXT, true);
FN_PH.sort((a, b) => b.k.length - a.k.length);
const FN_PHR_RX = FN_PH.map(p => ({ rx: new RegExp('(^|[^a-z0-9\'\\u0001-])' + p.k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/,\s*/g, ',\\s*').replace(/ /g, '\\s+') + '(?=$|[^a-z0-9\'\\u0001-])', 'gi'), o: p.o }));

/* ---------- tradução EN → PT-BR ---------- */
const FN_SKIPW = new Set(['não', 'sem', 'com', 'em', 'de', 'no', 'na', 'muito', 'levemente', 'totalmente', 'parcialmente']);
const FN_PL = new Set(['legumes', 'aves', 'frios', 'miúdos', 'frutos do mar', 'oleaginosas', 'sólidos', 'cortes']);
function fnAgree(pt, g, pl) {
  const w = String(pt).split(' ');
  for (let i = 0; i < w.length; i++) {
    let x = w[i]; if (FN_SKIPW.has(x)) continue;
    if (g === 'f') { if (x === 'cru') x = 'crua'; else if (/ês$/.test(x)) x = x.slice(0, -2) + 'esa'; else if (/eu$/.test(x)) x = x.slice(0, -2) + 'eia'; else if (/o$/.test(x)) x = x.slice(0, -1) + 'a'; }
    if (pl) x = /l$/.test(x) ? x.slice(0, -1) + 'is' : /m$/.test(x) ? x.slice(0, -1) + 'ns' : /[aeiou]$/.test(x) || x === 'cru' || x === 'crua' ? x + 's' : x;
    w[i] = x; break;
  }
  return w.join(' ');
}
const FN_CATDROP = new Set(['nuts', 'spices', 'spice', 'seeds', 'fish', 'mollusks', 'crustaceans', 'shellfish']);
const FN_MM = { '1/8': '3', '1/4': '6', '1/2': '13', '3/8': '10', '3/4': '19', '1': '25' };
function fnItems(raw) {
  const store = [], ph = o => { store.push(o); return ' \u0001' + (store.length - 1) + '\u0001 '; };
  let s = String(raw || '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').toLowerCase().replace(/[()\[\]]/g, ',').replace(/;/g, ',');
  s = s.replace(/trimmed to (\d+\/\d+|\d+)"? fat/g, (m, v) => ph({ k: 'v', en: 'trimmed', pt: v === '0' ? 'aparada sem gordura' : 'aparada com ' + (FN_MM[v] || v) + ' mm de gordura' }));
  FN_PHR_RX.forEach(p => { s = s.replace(p.rx, (m, pre) => pre + ph(p.o)); });
  const segs = [], unk = []; let cur = [];
  const push = it => cur.push(it);
  const word = w => {
    w = w.replace(/^["'.:]+|["'.:]+$/g, ''); if (!w) return;
    const m = /^\u0001(\d+)\u0001$/.exec(w); if (m) { push({ ...store[+m[1]] }); return; }
    if (/^[\d.,\/%"-]+$/.test(w)) { push({ k: 'num', pt: w.replace(/(\d)\.(\d)/g, '$1,$2').replace(/"/g, ''), en: w }); return; }
    let d = FN_D.get(w);
    if (!d) { const alts = [w.replace(/ies$/, 'y'), w.replace(/es$/, ''), w.replace(/s$/, ''), w.replace(/'s$/, '')]; for (const a of alts) { if (a !== w && FN_D.has(a)) { d = FN_D.get(a); break; } } }
    if (!d && w.indexOf('-') > 0) { const parts = w.split('-'); if (parts.every(p => FN_D.has(p) || FN_D.has(p.replace(/s$/, '')))) { parts.forEach(p => word(p)); return; } }
    if (!d) { unk.push(w); push({ k: 'u', pt: w, en: w }); return; }
    if (d.k === 'x') return;
    push({ ...d });
  };
  s.split(',').forEach(seg => { cur = []; seg.split(/\s+/).forEach(word); if (cur.length) segs.push(cur); });
  return { segs, unk };
}
function fnGroupPt(items, g0) {
  const nouns = [], props = [], adjs = [], nums = [];
  items.forEach(it => { if (it.k === 'n') nouns.push(it); else if (it.k === 'p') props.push(it); else if (it.k === 'num') nums.push(it); else adjs.push(it); });
  const g = nouns.length ? nouns[nouns.length - 1].g : (g0 || 'm');
  const head = nouns.slice().reverse().map((n, i) => i === 0 ? n.pt : (FN_MOD[n.pt] || n.pt)).join(' de ');
  const prop = props.map(p => p.pt).join(' '), num = nums.map(n => n.pt).join(' ');
  const pl = nouns.length && FN_PL.has(nouns[nouns.length - 1].pt), adj = adjs.map(a => (a.k === 'a' || a.k === 's') ? fnAgree(a.pt, g, pl) : a.pt).join(' ');
  const txt = nouns.length ? [num ? num + ' de' : '', head, prop, adj].filter(Boolean).join(' ') : [prop, adj, num].filter(Boolean).join(' ');
  return { txt, g, nouns: nouns.length };
}
function fnSegPt(items, g0) {
  const groups = [[]], conns = [];
  items.forEach(it => { if (it.k === 'c') { conns.push(it); groups.push([]); } else groups[groups.length - 1].push(it); });
  let out = '', g = null, nn = 0;
  groups.forEach((gr, i) => {
    if (i > 0) out += (out ? ' ' : '') + conns[i - 1].pt;
    if (gr.length) { const same = i > 0 && (conns[i - 1].en === 'and' || conns[i - 1].en === 'or') && !gr.some(x => x.k === 'n'); const r = fnGroupPt(gr, i === 0 ? g0 : (same ? g : null)); out += (out ? ' ' : '') + r.txt; if (i === 0) g = r.g; nn = Math.max(nn, r.nouns); }
  });
  return { txt: out.trim(), g: g || g0 || 'm', nouns: nn };
}
/* devolve { ok, pt, unk, why } — ok só quando TODAS as palavras foram reconhecidas e a estrutura é simples o bastante para uma tradução segura */
function fnTranslateEn(raw) {
  const { segs, unk } = fnItems(raw);
  if (!segs.length) return { ok: false, pt: '', unk: [], why: 'vazio' };
  if (unk.length) return { ok: false, pt: '', unk, why: 'palavras-desconhecidas' };
  let ani = null, cutIdx = -1; const skip = new Set(); let f0 = segs[0];
  /* categoria genérica seguida do alimento específico ("Nuts, almonds", "Fish, tuna"): a categoria é dispensada */
  if (segs.length > 1 && f0.length === 1 && FN_CATDROP.has(f0[0].en) && segs[1][0].k === 'n' && !/^(oil|sauce|juice|stick)/.test(segs[1][0].en)) { skip.add(0); f0 = segs[1]; segs.splice(0, 1); }
  if (f0.length === 1 && f0[0].k === 'n' && FN_ANI[f0[0].en]) {
    ani = FN_ANI[f0[0].en];
    for (let j = 1; j < segs.length; j++) { const s = segs[j]; if (s.length && FN_CUT.has(s[0].en) && s.filter(x => x.k === 'n').length <= 2) { cutIdx = j; while (segs[cutIdx + 1] && segs[cutIdx + 1].length && FN_CUT.has(segs[cutIdx + 1][0].en) && segs[cutIdx + 1].filter(x => x.k === 'n').length <= 2) { skip.add(cutIdx); cutIdx++; } break; } }
  }
  const rest = (s, r) => (s.length === 1 && s[0].k === 'n' && FN_ANI[s[0].en] ? 'de ' + (FN_ANI[s[0].en].de || 'carne bovina') : (s[0].k === 'n' && r.nouns > 0 ? 'de ' : '') + r.txt), parts = []; let g = 'm', complex = false;
  const chk = r => { if (r.nouns >= 3) complex = true; return r; };
  if (ani && cutIdx > 0) {
    const cs = chk(fnSegPt(segs[cutIdx], 'm')); g = cs.g;
    parts.push(cs.txt + (ani.adj ? ' ' + fnAgree(ani.adj, g) : ' de ' + ani.de));
    segs.forEach((s, j) => { if (j !== 0 && j !== cutIdx && !skip.has(j)) parts.push(rest(s, chk(fnSegPt(s, g)))); });
  } else {
    const h = chk(fnSegPt(f0, 'm')); g = h.g; parts.push(h.txt);
    segs.slice(1).forEach(s => parts.push(rest(s, chk(fnSegPt(s, g)))));
  }
  if (complex) return { ok: false, pt: '', unk: [], why: 'estrutura-complexa' };
  let pt = parts.join(' ').replace(/\s+/g, ' ').trim();
  /* repetições criadas pela junção ("cozido cozido", "de de") */
  pt = pt.replace(/\b(\S+)( \1\b)+/gi, '$1').replace(/\bde de\b/g, 'de').replace(/\bcom com\b/g, 'com');
  if (pt.split(" ").length > 22) return { ok: false, pt: '', unk: [], why: 'estrutura-complexa' };
  return pt ? { ok: true, pt, unk: [] } : { ok: false, pt: '', unk: [], why: 'vazio' };
}

/* ---------- idioma, correção de escrita e apresentação ---------- */
const FN_LEX = new Set(FN_LEX_TXT.split(' ')); FN_D.forEach(d => { if (d.k !== 'c' || true) FN_NOACC(d.pt).split(/[^a-z]+/).forEach(w => { if (w.length > 1) FN_LEX.add(w); }); });
['de', 'da', 'do', 'das', 'dos', 'com', 'sem', 'e', 'ou', 'em', 'para', 'ao', 'na', 'no', 'por'].forEach(w => FN_LEX.add(w));
const FN_ENW = new Set(['and', 'with', 'without', 'the', 'in', 'or', 'of', 'from', 'for', 'no', 'raw', 'cooked']); /* funções do inglês (nenhuma é palavra de alimento em português, exceto "no"/"in" ambíguas: só contam junto de outras) */
function fnLang(s, ds) {
  if (ds === 'taco') return 'pt'; if (/^usda/.test(ds || '')) return 'en';
  s = String(s || ''); if (/[ãõçáéíóúâêôà]/i.test(s)) return 'pt';
  const w = FN_NOACC(s).split(/[^a-z']+/).filter(Boolean); if (!w.length) return 'pt';
  let en = 0, pt = 0;
  w.forEach(x => { const base = x.replace(/s$/, ''), inEn = FN_D.has(x) || FN_D.has(base) || FN_PH.some(p => p.k === x), inPt = FN_LEX.has(x) || FN_LEX.has(base); if (inEn && !inPt) en++; else if (inPt && !inEn) pt++; });
  return en > pt ? 'en' : 'pt';
}
/* escrita em português: capitalização, espaços, pontuação, acentos e hífens. Não traduz. Idempotente. */
function fnPolish(s) {
  s = String(s == null ? '' : s).normalize('NFC').replace(/[\u00a0\t\r\n]+/g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
  if (!s) return s;
  s = s.replace(/\s+([,;:!?])/g, '$1').replace(/([,;:])(?=[^\s\d])/g, '$1 ').replace(/([!?])\1+/g, '$1').replace(/,\s*,+/g, ',').replace(/^[,;:.\-–—\s]+/, '').replace(/[,;:\-–—\s]+$/, '').replace(/\.+$/, '').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s{2,}/g, ' ');
  if (!s) return s;
  const letters = s.replace(/[^A-Za-zÀ-ÿ]/g, ''), allUp = letters.length > 1 && letters === letters.toUpperCase();
  const big = s.split(' ').filter(w => !FN_CONN.has(FN_NOACC(w)) && /^[A-Za-zÀ-ÿ]/.test(w)), allTitle = !allUp && big.length >= 2 && big.every(w => /^[A-ZÀ-Ý][a-zà-ÿ'-]+$/.test(w)); /* só "Arroz Integral Cozido" (tudo em Title Case) é reescrito; "Espinafre Nova Zelândia cru" já está correto */
  const words = s.split(' ').map((w, i) => {
    const m = /^([^A-Za-zÀ-ÿ0-9]*)(.*?)([^A-Za-zÀ-ÿ0-9%]*)$/.exec(w), pre = m[1], core = m[2], suf = m[3]; if (!core || /^\d/.test(core)) return w;
    const k = FN_NOACC(core); let c = core;
    if (FN_ACR.has(k)) c = core.toUpperCase();
    else if (FN_PROPER[k]) c = FN_PROPER[k];
    else if (FN_FIX[k] && (core === core.toLowerCase() || allUp || /^[A-ZÀ-Ý][a-zà-ÿ]+$/.test(core))) c = FN_FIX[k];
    else if (allUp) c = (i > 0 && !FN_LEX.has(k) && !FN_CONN.has(k) && k.length > 3) ? core.charAt(0) + core.slice(1).toLowerCase() : core.toLowerCase();
    else if (allTitle && i > 0 && /^[A-ZÀ-Ý][a-zà-ÿ'-]+$/.test(core) && FN_LEX.has(k)) c = core.toLowerCase(); /* "Arroz Integral Cozido" → palavras comuns em minúscula; marcas e nomes próprios ficam */
    return pre + c + suf;
  });
  s = words.join(' '); FN_HYPH.forEach(r => { s = s.replace(r[0], r[1]); });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const FN_CONN = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'sem', 'e', 'ou', 'em', 'para', 'ao', 'na', 'no', 'por']);
/* nome normalizado de um texto. opt: { ds, lang, user (nome digitado pela pessoa/IA: se a tradução não for 100% segura, mantém o texto) }.
   Devolve { name, on, ol, st }: st = 'pt' (já em português, só corrigido), 'tr' (traduzido), 'rev' (não foi possível traduzir com segurança: nome original preservado, para revisão), 'orig' (texto da pessoa mantido) */
const FN_MEMO = new Map();
function fnNormalize(raw, opt) {
  opt = opt || {}; const on = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim(); if (!on) return { name: '', on: '', ol: 'pt', st: 'pt' };
  const mk = (opt.ds || '') + '|' + (opt.lang || '') + '|' + (opt.user ? 1 : 0) + '|' + on, hit = FN_MEMO.get(mk); if (hit) return hit;
  const ol = opt.lang || fnLang(on, opt.ds); let r;
  if (ol === 'en') {
    const t = fnTranslateEn(on);
    if (t.ok) r = { name: fnPolish(t.pt), on, ol, st: 'tr' };
    else if (opt.user) r = { name: fnPolish(on), on, ol: 'pt', st: 'orig' };
    else r = { name: fnPolish(on), on, ol, st: 'rev', why: t.why, unk: t.unk };
  } else r = { name: fnPolish(on), on, ol: 'pt', st: 'pt' };
  if (FN_MEMO.size > 20000) FN_MEMO.clear(); FN_MEMO.set(mk, r); return r;
}
/* chave de comparação (duplicados por grafia, acento, maiúscula, hífen, plural simples e ordem das palavras) */
function fnKey(s) {
  return FN_NOACC(s).replace(/[^a-z0-9%]+/g, ' ').split(' ').filter(w => w && (w === 'com' || w === 'sem' || !FN_CONN.has(w))).map(w => w.length > 3 ? w.replace(/(ões|oes)$/, 'ao').replace(/(ais|eis)$/, 'al').replace(/s$/, '') : w).sort().join(' ');
}
/* ---------- camada de apresentação: nome curto, preparo, características e sinônimos (não toca em valores, ids nem no nome original) ---------- */
const FN_PREPS = { cru: 'Cru', cozido: 'Cozido', grelhado: 'Grelhado', assado: 'Assado', frito: 'Frito', refogado: 'Refogado', ensopado: 'Ensopado', fervido: 'Fervido', vapor: 'Ao vapor', desidratado: 'Desidratado', defumado: 'Defumado', chapa: 'Na chapa' };
const FN_PREP_RX = { cru: /\bcru[as]?\b/, cozido: /(?<!pre-)(?<!pre )\bcozid[oa]s?\b(?! (no|ao) vapor)/, grelhado: /\bgrelhad[oa]s?\b/, assado: /\bassad[oa]s?\b/, frito: /\bfrit[oa]s?\b/, refogado: /\brefogad[oa]s?\b/, ensopado: /\bensopad[oa]s?\b/, fervido: /\bfervid[oa]s?\b/, vapor: /\b(no|ao) vapor\b/, desidratado: /\bdesidratad[oa]s?\b/, defumado: /\bdefumad[oa]s?\b/, chapa: /\bna chapa\b/ };
/* preparo citado num texto; vazio quando não há ou quando há mais de um (não se adivinha) */
function fnPrepOf(s) { const t = FN_NOACC(s), hit = Object.keys(FN_PREP_RX).filter(k => FN_PREP_RX[k].test(t)); return hit.length === 1 ? hit[0] : ''; }
const FN_CAR = [['Empanado', /\b(empanad[oa]s?|a milanesa)\b/], ['Sem pele', /\bsem (a )?pele\b/], ['Com pele', /\bcom (a )?pele\b/], ['Sem osso', /\bsem osso\b/], ['Com osso', /\bcom osso\b/], ['Sem gordura', /\bsem gordura\b/], ['Com gordura', /\bcom gordura\b/],
  ['Integral', /\bintegra(l|is)\b/], ['Sem açúcar', /\bsem acucar\b|\bzero acucar\b/], ['Com açúcar', /\bcom acucar\b|\badocad[oa]\b/], ['Desnatado', /\bdesnatad[oa]\b/], ['Light', /\blight\b/], ['Sem sal', /\bsem sal\b/], ['Com óleo', /\bcom oleo\b/], ['Sem óleo', /\bsem oleo\b/]];
const fnCarOf = s => { const t = FN_NOACC(s), ret = /empanado retirado/.test(t); return FN_CAR.filter(c => c[1].test(t) && !(ret && c[0] === 'Empanado')).map(c => c[0]); };
/* termos que as pessoas usam na pesquisa */
const FN_SYN = [[/\bempanad[oa]/, 'à milanesa'], [/\ba milanesa\b/, 'empanado'], [/\bmandioca\b/, 'aipim macaxeira'], [/\btangerina\b/, 'mexerica bergamota'], [/\babobora\b/, 'jerimum'], [/\bfile-mignon\b|\bfile mignon\b/, 'filé mignon'], [/\bcarne moida\b|\bmoid[oa]\b/, 'carne moída'], [/\bcuscuz\b/, 'cuzcuz'], [/\bbiscoito\b/, 'bolacha']];
const fnSynOf = s => { const t = FN_NOACC(s); return FN_SYN.filter(x => x[0].test(t) && !(x[1] === 'à milanesa' && /empanado retirado/.test(t))).map(x => x[1]); };
/* TACO (já em português): "Frango, peito, sem pele, grelhado" → "Peito de frango grelhado sem pele" */
const FN_TACO_CUT = /^(acém|patinho|picanha|maminha|fraldinha|alcatra|contra-filé|filé mignon|coxão duro|coxão mole|lagarto|cupim|músculo|paleta)\b/i;
function fnTacoName(desc) {
  const p = String(desc || '').split(',').map(x => x.trim()).filter(Boolean); if (p.length < 2) return fnPolish(desc);
  const head = p[0].toLowerCase(); let base = '', rest = [];
  const part = x => /^(peito|coxa|sobrecoxa|asa|filé|coração|fígado|orelha|rabo|costela|lombo|pernil|bisteca)\b/i.test(x);
  if ((head === 'frango' || head === 'porco' || head === 'peru') && part(p[1])) { base = p[1] + ' de ' + head; rest = p.slice(2); }
  else if (head === 'carne' && /^bovina$/i.test(p[1]) && p[2]) { base = FN_TACO_CUT.test(p[2]) ? p[2] : p[2] + ' de boi'; rest = p.slice(3); }
  else return fnPolish(p.join(' '));
  const isPrep = x => !!fnPrepOf(x) && x.split(' ').length === 1;
  return fnPolish([base].concat(rest.filter(isPrep), rest.filter(x => !isPrep(x))).join(' '));
}
/* nomes antigos da biblioteca nativa → nomes simplificados (só quando o texto ainda é exatamente o original) */
const FN_NATIVE = { 'Pêra': 'Pera', 'Frango grelhado (peito)': 'Peito de frango grelhado', 'Carne bovina grelhada (patinho)': 'Patinho grelhado', 'Peixe grelhado (tilápia)': 'Tilápia grelhada', 'Tapioca (goma hidratada)': 'Tapioca (goma)', 'Suco de laranja natural (sem açúcar)': 'Suco de laranja sem açúcar', 'Arroz de leite (sem açúcar)': 'Arroz de leite sem açúcar' };
/* aplica a normalização a um alimento da biblioteca do usuário (S.bl.foods) sem tocar em id, valores, porções, favoritos ou referências.
   Só o NOME (e marcadores locais) mudam. Nome que a pessoa editou de propósito só recebe a correção de escrita, nunca uma tradução. Idempotente. */
function fnApplyFood(f) {
  if (!f || typeof f.name !== 'string' || !f.name.trim()) return false;
  if (FN_NATIVE[f.name]) { if (!f.on) f.on = f.name; f.name = FN_NATIVE[f.name]; return true; }
  const cur = f.name, src = f.src && typeof f.src === 'object' ? f.src : null; let r;
  if (f.cid && src && src.dn) { const n = fnPolish(cur); if (n === cur) return false; f.name = n; return true; } /* nome de exibição já curado no catálogo: nunca volta à tradução automática */
  if (f.cid && src && src.item && src.ds) {
    const orig = String(src.item), derived = cur === orig || fnKey(cur) === fnKey(orig) || (src.ds === 'taco');
    r = derived ? fnNormalize(orig, { ds: src.ds }) : fnNormalize(cur, { user: true, lang: 'pt' });
    if (derived && r.st === 'rev') r = { name: fnPolish(cur), on: orig, ol: 'en', st: 'rev' };
  } else r = fnNormalize(cur, { user: true });
  let ch = false;
  if (r.name && r.name !== cur) { if (!f.on && !(src && src.item) && r.on) f.on = r.on; f.name = r.name; ch = true; }
  if (r.st === 'rev') { if (!f.nr) { f.nr = 1; ch = true; } } else if (f.nr) { delete f.nr; ch = true; }
  return ch;
}
/* texto exibido para um nome guardado fora da biblioteca (ex.: foto do nome no histórico): só correção de escrita e tradução segura, nunca grava */
function fnShow(name) { const r = fnNormalize(name, { user: true }); return r.name || String(name || ''); }
if (typeof module !== 'undefined' && module.exports) module.exports = { FN_VER, FN_D, FN_LEX, fnLang, fnPolish, fnNormalize, fnTranslateEn, fnKey, fnApplyFood, fnShow, fnItems, FN_CUT, FN_PREPS, fnPrepOf, fnCarOf, fnSynOf, fnTacoName, FN_NATIVE };
