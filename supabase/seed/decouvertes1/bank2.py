# Découvertes 1 — soru bankası genişletme (Ünite 1–6) → bank2.sql
import json

U = {}
def add(u, t, d): U.setdefault(u, []).append((t, d))
def conj(u, sentence, verb, answer, de=None):
    add(u, 'conj', {k: v for k, v in dict(sentence=sentence, verb=verb, answer=answer, de=de).items() if v})
def order(u, chunks, de, extra):
    add(u, 'order', dict(chunks=chunks, answer=' '.join(chunks), de=de, extra=extra))
def reading(u, title, text, questions): add(u, 'reading', dict(title=title, text=text, questions=questions))
def writing(u, prompt, hints, checks, min_words=15): add(u, 'writing', dict(prompt=prompt, hints=hints, checks=[dict(label=l, re=r) for l, r in checks], min_words=min_words))
WHO = lambda q, ans, opts: dict(type='who', q=q, options=opts, answer=ans)
TF = lambda q, ans: dict(type='tf', q=q, answer=ans)
CH = lambda q, opts, ans: dict(type='choice', q=q, options=opts, answer=ans)
SH = lambda q, answer, keywords: dict(type='short', q=q, answer=answer, keywords=keywords)
NEG = "\\bn'|\\bne\\b|n’"
DATE = "le \\w+ (janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)"
ADJ = "\\b(bleue?s?|verte?s?|grise?s?|blanc|blanche|jaunes?|rouges?|grande?s?|petite?s?|jolie?s?|belle|beau|chaud|super)\\b"

# ---------------- Unité 1 ----------------
for s, v, a, de in [
    ("Tu ___ nouvelle ici?", "être", "es", "Bist du neu hier?"),
    ("Je ___ Max, et toi?", "être", "suis", "Ich bin Max, und du?"),
    ("Lola et moi, nous ___ copines.", "être", "sommes", "Lola und ich sind Freundinnen."),
    ("Ils ___ dans la classe de Léo.", "être", "sont", "Sie sind in Léos Klasse."),
    ("Vous ___ de Paris aussi?", "être", "êtes", "Seid ihr auch aus Paris?"),
    ("Monsieur Martin ___ le prof de français.", "être", "est", "Herr Martin ist der Französischlehrer."),
    ("Vous vous ___ comment?", "s'appeler", "appelez", "Wie heißt ihr?"),
    ("Nous nous ___ Emma et Lucie.", "s'appeler", "appelons", "Wir heißen Emma und Lucie."),
    ("Je m'___ Malika.", "s'appeler", "appelle", "Ich heiße Malika."),
    ("Tu ___ où? — J'habite à Paris.", "habiter", "habites", "Wo wohnst du?"),
    ("Nous ___ rue de Rennes.", "habiter", "habitons", "Wir wohnen in der Rue de Rennes."),
    ("Elles ___ à Lyon.", "habiter", "habitent", "Sie wohnen in Lyon."),
]: conj(1, s, v, a, de)
for ch, de, ex in [
    (["Salut,", "je", "suis", "Léo."], "Hallo, ich bin Léo.", ["es", "est"]),
    (["C'est", "la", "copine", "de", "Lola."], "Das ist Lolas Freundin.", ["le", "une"]),
    (["Il", "s'appelle", "comment,", "le", "garçon?"], "Wie heißt der Junge?", ["la", "t'appelles"]),
    (["Nous", "sommes", "dans", "la", "cour."], "Wir sind auf dem Schulhof.", ["sont", "le"]),
    (["Voilà", "un", "copain", "et", "une", "copine."], "Da sind ein Freund und eine Freundin.", ["la", "le"]),
    (["Vous", "êtes", "en", "sixième?"], "Seid ihr in der sechsten Klasse?", ["est", "sommes"]),
    (["Lola", "habite", "à", "Paris", "aussi."], "Lola wohnt auch in Paris.", ["habites", "au"]),
    (["Au", "revoir", "et", "à", "demain!"], "Tschüss und bis morgen!", ["la", "au"]),
]: order(1, ch, de, ex)
reading(1, "La nouvelle élève", (
    "Aujourd'hui, il y a une nouvelle élève dans la classe de Max. Elle s'appelle Malika. Elle est de Marseille. "
    "Max dit: «Salut! Je m'appelle Max. Et voilà Léo, c'est le copain de Lola.» Malika est contente. "
    "Les élèves sont sympas. La prof, Madame Dubois, est sympa aussi."), [
    TF("Malika est de Marseille.", True),
    CH("Qui est nouvelle?", ["Malika", "Lola", "Madame Dubois"], 0),
    WHO("Il dit «Salut!» à Malika.", [0], ["Max", "Léo", "Malika"]),
    TF("La prof est un monsieur.", False),
    SH("Comment s'appelle la prof?", "Madame Dubois.", ["dubois"]),
])
reading(1, "Dans la cour", (
    "Dans la cour, il y a beaucoup d'élèves. Voilà Emma et Lucie. Elles sont en sixième. "
    "Emma est de Paris, Lucie est de Lyon. Et qui est-ce? C'est Hugo, le frère d'Emma. Il est en cinquième. "
    "«Salut, Hugo, ça va?» — «Oui, ça va bien, merci!»"), [
    TF("Emma et Lucie sont en sixième.", True),
    CH("Lucie est de …", ["Paris", "Lyon", "Nice"], 1),
    WHO("Il est en cinquième.", [2], ["Emma", "Lucie", "Hugo"]),
    SH("Qui est le frère d'Emma?", "Hugo.", ["hugo"]),
    TF("Emma est de Lyon.", False),
])
writing(1, "Stell einen Freund oder eine Freundin vor: Name, woher, Klasse.",
        ["Voilà …", "Il/Elle s'appelle …", "Il/Elle est de …", "Il/Elle est en sixième."],
        [("Voilà / C'est …", "voilà|c'est|c’est"), ("s'appelle", "s'appelle|s’appelle"), ("est de … / habite à …", "est de|habite"), ("est en (sixième …)", "est en \\w+")], 12)
writing(1, "Dialog auf dem Schulhof: Begrüßung, Name, woher, Verabschiedung.",
        ["Salut! Ça va?", "Tu t'appelles comment?", "Tu es de …?", "Au revoir!"],
        [("Begrüßung: Salut / Bonjour", "salut|bonjour"), ("Name fragen: tu t'appelles", "appelles|appelle"), ("Ça va?", "ça va|ca va"), ("Abschied: au revoir / à demain", "au revoir|à demain|à plus")], 15)

# ---------------- Unité 2 ----------------
for s, v, a, de in [
    ("Le samedi, nous ___ au tennis.", "jouer", "jouons", "Samstags spielen wir Tennis."),
    ("Tu ___ le rap?", "aimer", "aimes", "Magst du Rap?"),
    ("Vous ___ souvent la télé?", "regarder", "regardez", "Seht ihr oft fern?"),
    ("Elles ___ de la musique dans la chambre.", "écouter", "écoutent", "Sie hören Musik im Zimmer."),
    ("Je ___ au foot avec Max.", "jouer", "joue", "Ich spiele mit Max Fußball."),
    ("Max ne ___ pas le tennis.", "aimer", "aime", "Max mag Tennis nicht."),
    ("Il ___ un frère et une sœur.", "avoir", "a", "Er hat einen Bruder und eine Schwester."),
    ("Vous ___ un chat?", "avoir", "avez", "Habt ihr eine Katze?"),
    ("Les garçons ___ dans le parc.", "jouer", "jouent", "Die Jungen spielen im Park."),
    ("Nous ___ une BD.", "chercher", "cherchons", "Wir suchen einen Comic."),
    ("J'___ le sport.", "adorer", "adore", "Ich liebe Sport."),
    ("Tu ___ français?", "parler", "parles", "Sprichst du Französisch?"),
]: conj(2, s, v, a, de)
for ch, de, ex in [
    (["Nous", "jouons", "au", "tennis", "le", "samedi."], "Wir spielen samstags Tennis.", ["jouent", "à"]),
    (["Il", "n'aime", "pas", "la", "musique", "classique."], "Er mag keine klassische Musik.", ["ne", "le"]),
    (["Tu", "écoutes", "de", "la", "musique?"], "Hörst du Musik?", ["écoute", "le"]),
    (["Elles", "ont", "un", "chien", "et", "un", "chat."], "Sie haben einen Hund und eine Katze.", ["sont", "une"]),
    (["Max", "joue", "de", "la", "guitare."], "Max spielt Gitarre.", ["au", "à"]),
    (["Le", "soir,", "nous", "regardons", "la", "télé."], "Abends sehen wir fern.", ["regardez", "le"]),
    (["Vous", "n'avez", "pas", "de", "portable?"], "Habt ihr kein Handy?", ["ne", "un"]),
    (["J'adore", "le", "foot,", "mais", "je", "n'aime", "pas", "le", "tennis."], "Ich liebe Fußball, aber ich mag Tennis nicht.", ["la", "ne"]),
]: order(2, ch, de, ex)
reading(2, "Le portable de Hugo", (
    "Hugo a un portable. Il adore les jeux vidéo. Le soir, il joue sur son portable, mais sa mère n'aime pas ça. "
    "Elle dit: «Hugo, tu regardes trop ton portable!» Alors, Hugo joue au foot avec ses copains dans le parc. "
    "Il aime aussi la musique: il écoute du rap."), [
    TF("Hugo n'a pas de portable.", False),
    CH("Qu'est-ce que Hugo adore?", ["les jeux vidéo", "le tennis", "la danse"], 0),
    WHO("Elle n'aime pas ça.", [1], ["Hugo", "la mère"]),
    SH("Où Hugo joue au foot?", "Dans le parc.", ["parc"]),
    TF("Hugo écoute du rap.", True),
])
reading(2, "Les activités de la classe", (
    "Dans la classe de Lola, les élèves ont beaucoup d'activités. Lola et Emma dansent le mercredi. "
    "Max joue au basket. Léo n'aime pas le sport: il dessine et il chante. Malika joue du piano. "
    "Le vendredi, toute la classe chante ensemble."), [
    WHO("Elles dansent le mercredi.", [0, 1], ["Lola", "Emma", "Max", "Léo"]),
    WHO("Il n'aime pas le sport.", [1], ["Max", "Léo", "Malika"]),
    CH("Malika joue …", ["au basket", "du piano", "de la guitare"], 1),
    TF("Max joue au basket.", True),
    SH("Qu'est-ce que la classe fait le vendredi?", "Elle chante ensemble.", ["chant"]),
])
writing(2, "Schreibe über eine Person aus deiner Familie oder einen Freund: Was macht er/sie gern, was nicht?",
        ["Mon frère / Ma copine …", "Il/Elle aime …", "Il/Elle joue au …", "Il/Elle n'aime pas …"],
        [("aime / adore", "\\b(aime|adore)\\b"), ("Olumsuz: n'aime pas …", NEG), ("joue au / à la / du / de la", "jou\\w* (au|à la|à l'|du|de la)"), ("il / elle", "\\b(il|elle)\\b")], 15)
writing(2, "E-Mail an eine neue Brieffreundin: deine Hobbys und was du am Wochenende machst.",
        ["Salut …!", "Moi, j'aime …", "Le samedi, je …", "Et toi?"],
        [("Begrüßung", "salut|bonjour|cher|chère"), ("j'aime / j'adore", "j'aime|j’aime|j'adore|j’adore"), ("Wochenende: samedi / dimanche", "samedi|dimanche|week-end"), ("Frage: Et toi? / Tu aimes …?", "et toi|tu aimes|tu joues")], 20)

# ---------------- Unité 3 ----------------
for s, v, a, de in [
    ("J'___ onze ans.", "avoir", "ai", "Ich bin elf."),
    ("Ma sœur ___ huit ans.", "avoir", "a", "Meine Schwester ist acht."),
    ("Nous ___ deux chats.", "avoir", "avons", "Wir haben zwei Katzen."),
    ("Tes parents ___ une voiture?", "avoir", "ont", "Haben deine Eltern ein Auto?"),
    ("Tu ___ un cadeau pour moi?", "avoir", "as", "Hast du ein Geschenk für mich?"),
    ("On ___ l'anniversaire de Jules samedi.", "fêter", "fête", "Wir feiern Samstag Jules' Geburtstag."),
    ("Les enfants ___ des gâteaux.", "manger", "mangent", "Die Kinder essen Kuchen."),
    ("Nous ___ «Joyeux anniversaire!»", "chanter", "chantons", "Wir singen „Zum Geburtstag viel Glück!“"),
    ("Vous ___ vos copains?", "inviter", "invitez", "Ladet ihr eure Freunde ein?"),
    ("Alice ___ dans l'arbre.", "monter", "monte", "Alice klettert auf den Baum."),
    ("Jules ___ sa sœur.", "aider", "aide", "Jules hilft seiner Schwester."),
    ("Ils ___ les cadeaux.", "regarder", "regardent", "Sie schauen die Geschenke an."),
]: conj(3, s, v, a, de)
for ch, de, ex in [
    (["Ma", "sœur", "a", "huit", "ans."], "Meine Schwester ist acht.", ["mon", "est"]),
    (["C'est", "ton", "cadeau?", "—", "Oui,", "merci!"], "Ist das dein Geschenk? — Ja, danke!", ["ta", "tes"]),
    (["Ses", "grands-parents", "habitent", "à", "Fontainebleau."], "Seine Großeltern wohnen in Fontainebleau.", ["sa", "habite"]),
    (["Nous", "fêtons", "l'anniversaire", "de", "Jules."], "Wir feiern Jules' Geburtstag.", ["fêtent", "la"]),
    (["Mon", "anniversaire,", "c'est", "le", "premier", "mai."], "Mein Geburtstag ist am ersten Mai.", ["ma", "la"]),
    (["Tu", "invites", "tes", "copains?"], "Lädst du deine Freunde ein?", ["ton", "invite"]),
    (["Voilà", "son", "père", "et", "sa", "mère."], "Das sind sein Vater und seine Mutter.", ["ses", "ma"]),
    (["Il", "a", "douze", "ans", "aujourd'hui."], "Er wird heute zwölf.", ["est", "as"]),
]: order(3, ch, de, ex)
reading(3, "L'anniversaire de Malika", (
    "Le 15 mars, c'est l'anniversaire de Malika. Elle a douze ans. Elle invite ses copines Lola et Emma. "
    "Sa mère prépare un gâteau au chocolat. Son petit frère Karim chante «Joyeux anniversaire». "
    "Lola a un cadeau pour Malika: un livre. Emma a une BD. Malika est très contente."), [
    CH("Quand est l'anniversaire de Malika?", ["le 15 mars", "le 15 mai", "le 5 mars"], 0),
    TF("Malika a onze ans.", False),
    WHO("Il chante «Joyeux anniversaire».", [0], ["Karim", "Lola", "Emma"]),
    CH("Le cadeau de Lola, c'est …", ["un livre", "une BD", "un gâteau"], 0),
    SH("Qui prépare le gâteau?", "Sa mère.", ["mère"]),
])
reading(3, "La famille de Jules", (
    "Jules a une famille un peu spéciale. Ses parents sont séparés. Il habite avec son père et sa belle-mère Sophie. "
    "Alice est sa demi-sœur; elle a huit ans. Le week-end, Jules va chez sa mère. "
    "Ses grands-parents habitent à Fontainebleau. Ils ont une grande maison et un jardin avec un arbre."), [
    TF("Jules habite avec sa mère.", False),
    WHO("Elle a huit ans.", [1], ["Sophie", "Alice"]),
    CH("Où habitent les grands-parents?", ["à Paris", "à Fontainebleau", "à Lyon"], 1),
    SH("Qu'est-ce qu'il y a dans le jardin?", "Un arbre.", ["arbre"]),
    TF("Sophie est la belle-mère de Jules.", True),
])
writing(3, "Stelle deine Familie vor: Namen, Alter und was sie gern machen.",
        ["Voilà ma famille.", "Mon père s'appelle …", "Ma sœur a … ans.", "Mes grands-parents …"],
        [("mon / ma / mes", "\\b(mon|ma|mes)\\b"), ("Alter: … ans", "\\bans\\b"), ("s'appelle", "s'appelle|s’appelle"), ("Aktivität: aime / joue / habite", "\\b(aime|adore|joue|habite)\\b")], 20)
writing(3, "Beschreibe deine Geburtstagsfeier: wann, wer kommt, Geschenke, Essen.",
        ["Mon anniversaire, c'est le …", "J'invite …", "Mon cadeau, c'est …", "On mange …"],
        [("Datum: le … (mois)", DATE), ("inviter", "invit"), ("cadeau", "cadeau"), ("Essen: mange / gâteau", "mang|gâteau")], 20)

# ---------------- Unité 4 ----------------
for s, v, a, de in [
    ("Nous ___ au CDI après la cantine.", "aller", "allons", "Wir gehen nach der Kantine ins CDI."),
    ("Je ___ à la piscine le mercredi.", "aller", "vais", "Mittwochs gehe ich ins Schwimmbad."),
    ("Ils ___ au cinéma ce soir.", "aller", "vont", "Sie gehen heute Abend ins Kino."),
    ("Tu ___ où? — Je vais à la gare.", "aller", "vas", "Wohin gehst du?"),
    ("Vous ___ chez Lola?", "aller", "allez", "Geht ihr zu Lola?"),
    ("Je ___ mes devoirs au CDI.", "faire", "fais", "Ich mache meine Hausaufgaben im CDI."),
    ("Il ___ du judo.", "faire", "fait", "Er macht Judo."),
    ("Qu'est-ce que vous ___ samedi?", "faire", "faites", "Was macht ihr am Samstag?"),
    ("Elles ___ du vélo dans le parc.", "faire", "font", "Sie fahren Rad im Park."),
    ("Le cours ___ à huit heures.", "commencer", "commence", "Der Unterricht beginnt um acht."),
    ("Nous ___ à midi.", "manger", "mangeons", "Wir essen um zwölf."),
    ("Tom ___ à la maison.", "rentrer", "rentre", "Tom geht nach Hause."),
]: conj(4, s, v, a, de)
for ch, de, ex in [
    (["Je", "vais", "au", "collège", "à", "pied."], "Ich gehe zu Fuß zur Schule.", ["à la", "vas"]),
    (["Nous", "faisons", "nos", "devoirs", "au", "CDI."], "Wir machen unsere Hausaufgaben im CDI.", ["font", "à la"]),
    (["Le", "cours", "de", "maths", "commence", "à", "dix", "heures."], "Mathe beginnt um zehn.", ["au", "commencent"]),
    (["Elle", "va", "à", "la", "piscine", "avec", "Lola."], "Sie geht mit Lola ins Schwimmbad.", ["au", "vont"]),
    (["Il", "est", "midi", "et", "demi."], "Es ist halb eins.", ["demie", "heures"]),
    (["Tu", "ne", "vas", "pas", "à", "la", "cantine?"], "Gehst du nicht in die Kantine?", ["n'", "au"]),
    (["Qu'est-ce", "que", "tu", "fais", "le", "mercredi?"], "Was machst du mittwochs?", ["fait", "la"]),
    (["Ils", "vont", "à", "l'école", "en", "bus."], "Sie fahren mit dem Bus zur Schule.", ["au", "va"]),
]: order(4, ch, de, ex)
reading(4, "La journée de Lola", (
    "Le lundi, Lola a cours de huit heures à seize heures. D'abord, elle a deux heures de français. "
    "À dix heures, c'est la récréation. Après, elle a maths et anglais. À midi, elle mange à la cantine. "
    "L'après-midi, elle a sport. Lola adore le sport, mais elle n'aime pas les maths. Après les cours, elle va à la piscine avec Max."), [
    CH("À quelle heure commencent les cours?", ["à huit heures", "à dix heures", "à midi"], 0),
    TF("Lola aime les maths.", False),
    CH("Où mange Lola à midi?", ["à la maison", "à la cantine", "au café"], 1),
    SH("Où va Lola après les cours?", "À la piscine avec Max.", ["piscine"]),
    TF("À dix heures, c'est la récréation.", True),
])
reading(4, "Le samedi de Max", (
    "Le samedi, Max n'a pas cours. Le matin, il fait du foot avec son club. À midi, il mange chez ses grands-parents. "
    "L'après-midi, il va au cinéma avec Léo et Lola. Le film commence à quinze heures. Après le film, ils vont au café. "
    "Le soir, Max est fatigué, mais content."), [
    TF("Le samedi, Max a cours.", False),
    CH("Qu'est-ce que Max fait le matin?", ["du foot", "du judo", "du vélo"], 0),
    WHO("Il mange chez ses grands-parents.", [0], ["Max", "Léo"]),
    CH("À quelle heure commence le film?", ["à treize heures", "à quinze heures", "à dix-sept heures"], 1),
    SH("Où vont-ils après le film?", "Au café.", ["café"]),
])
writing(4, "Beschreibe einen Schultag: Fächer, Uhrzeiten, was du magst und was nicht.",
        ["Le lundi, j'ai …", "À huit heures, …", "J'aime … / Je n'aime pas …", "À midi, je mange …"],
        [("Uhrzeit: à … heures", "heures?|midi"), ("j'ai (cours de …)", "j'ai|j’ai"), ("aime / adore", "\\b(aime|adore)\\b"), ("Olumsuz: ne … pas", NEG)], 20)
writing(4, "Nachricht an einen Freund: Lade ihn ein, am Samstag etwas zu machen (wohin, wann).",
        ["Salut …!", "Tu es libre samedi?", "On va au / à la …", "Rendez-vous à … heures."],
        [("Begrüßung", "salut|coucou|bonjour"), ("Einladung: Tu es libre? / On va …", "libre|tu viens|on va"), ("au / à la / à l'", "\\b(au|à la|à l'|aux)\\b"), ("Uhrzeit", "heures?|midi")], 15)

# ---------------- Unité 5 ----------------
for s, v, a, de in [
    ("Je ___ un croissant.", "prendre", "prends", "Ich nehme ein Croissant."),
    ("Elle ___ le bus pour aller au théâtre.", "prendre", "prend", "Sie nimmt den Bus zum Theater."),
    ("Vous ___ des places pour le spectacle?", "acheter", "achetez", "Kauft ihr Plätze für die Aufführung?"),
    ("J'___ deux billets.", "acheter", "achète", "Ich kaufe zwei Karten."),
    ("Nous ___ le métro.", "prendre", "prenons", "Wir nehmen die U-Bahn."),
    ("Ils ne ___ pas la question.", "comprendre", "comprennent", "Sie verstehen die Frage nicht."),
    ("Tu ___ l'anglais?", "comprendre", "comprends", "Verstehst du Englisch?"),
    ("Je ___ jouer le rôle du roi.", "aller (futur composé)", "vais", "Ich werde die Rolle des Königs spielen."),
    ("Tu ___ venir ce soir?", "aller (futur composé)", "vas", "Wirst du heute Abend kommen?"),
    ("Elle ___ filmer la pièce.", "aller (futur composé)", "va", "Sie wird das Stück filmen."),
    ("Vous ___ regarder le spectacle?", "aller (futur composé)", "allez", "Werdet ihr die Aufführung anschauen?"),
    ("Les élèves ___ leurs parents.", "appeler", "appellent", "Die Schüler rufen ihre Eltern an."),
]: conj(5, s, v, a, de)
for ch, de, ex in [
    (["Je", "vais", "acheter", "une", "crêpe."], "Ich werde einen Crêpe kaufen.", ["vas", "achète"]),
    (["Est-ce", "que", "vous", "prenez", "un", "café?"], "Nehmen Sie einen Kaffee?", ["prends", "qu'"]),
    (["Une", "boisson", "coûte", "deux", "euros."], "Ein Getränk kostet zwei Euro.", ["coûtent", "un"]),
    (["Nous", "allons", "jouer", "une", "pièce", "de", "théâtre."], "Wir werden ein Theaterstück spielen.", ["vont", "jouons"]),
    (["Qu'est-ce", "que", "tu", "prends?"], "Was nimmst du?", ["prend", "est-ce"]),
    (["Ils", "achètent", "des", "billets", "pour", "le", "spectacle."], "Sie kaufen Karten für die Aufführung.", ["achète", "la"]),
    (["Florian", "va", "arriver", "avec", "son", "père."], "Florian wird mit seinem Vater ankommen.", ["vont", "sa"]),
    (["Est-ce", "que", "tu", "as", "le", "trac?"], "Hast du Lampenfieber?", ["es", "la"]),
]: order(5, ch, de, ex)
reading(5, "À la buvette", (
    "Après le spectacle, les parents et les élèves vont à la buvette. Max vend les boissons. "
    "Une dame demande: «Est-ce que vous avez du jus d'orange?» — «Oui, madame. Un jus d'orange coûte un euro cinquante.» "
    "La dame prend deux jus et une crêpe. Ça fait cinq euros. Florian achète un coca pour son père. La buvette est un grand succès!"), [
    WHO("Il vend les boissons.", [0], ["Max", "Florian"]),
    CH("Combien coûte un jus d'orange?", ["un euro", "un euro cinquante", "deux euros"], 1),
    TF("La dame prend une crêpe.", True),
    SH("Qu'est-ce que Florian achète?", "Un coca pour son père.", ["coca"]),
    TF("La buvette n'a pas de succès.", False),
])
reading(5, "Le projet de la classe", (
    "La classe de Lola va faire un film. Lola va écrire l'histoire. Max et Léo vont jouer les rôles principaux. "
    "Malika va filmer avec une caméra. Le prof va aider les élèves. Est-ce que le film va être bien? "
    "Les élèves vont présenter le film à leurs parents en juin."), [
    WHO("Elle va écrire l'histoire.", [0], ["Lola", "Malika"]),
    WHO("Ils vont jouer les rôles principaux.", [0, 1], ["Max", "Léo", "Malika"]),
    CH("Quand vont-ils présenter le film?", ["en mai", "en juin", "en juillet"], 1),
    SH("Qui va filmer?", "Malika.", ["malika"]),
    TF("Le prof ne va pas aider.", False),
])
writing(5, "Was wirst du am Wochenende machen? Schreibe 4 Sätze mit aller + Infinitiv.",
        ["Samedi, je vais …", "Dimanche, nous allons …", "Mon frère va …", "Le soir, on va …"],
        [("aller + Infinitiv (je vais jouer …)", "\\b(vais|vas|va|allons|allez|vont) \\w+(er|ir|re)\\b"), ("samedi / dimanche / week-end", "samedi|dimanche|week-end"), ("nous / on", "\\b(nous|on)\\b")], 20)
writing(5, "Interview: Stelle einem Schauspieler 4 Fragen (Est-ce que, Qu'est-ce que, Combien, Quand / Où).",
        ["Est-ce que tu as le trac?", "Qu'est-ce que tu …?", "Combien de …?", "Quand …?"],
        [("Est-ce que …?", "est-ce que|est-ce qu"), ("Qu'est-ce que …?", "qu'est-ce|qu’est-ce"), ("Combien …?", "combien"), ("Quand / Où / Qui …?", "\\b(quand|où|qui)\\b")], 15)

# ---------------- Unité 6 ----------------
for s, v, a, de in [
    ("Nous ___ la mer depuis la terrasse.", "voir", "voyons", "Wir sehen das Meer von der Terrasse aus."),
    ("Tu ___ le bateau là-bas?", "voir", "vois", "Siehst du das Boot dort?"),
    ("Vous ne ___ pas les dauphins?", "voir", "voyez", "Seht ihr die Delfine nicht?"),
    ("Les touristes ___ les palmiers.", "voir", "voient", "Die Touristen sehen die Palmen."),
    ("Il ___ froid ce matin.", "faire", "fait", "Heute Morgen ist es kalt."),
    ("Il ___ beaucoup à Paris, mais pas à Nice.", "pleuvoir", "pleut", "In Paris regnet es viel, aber nicht in Nizza."),
    ("Max ___ la ville à ses copines.", "montrer", "montre", "Max zeigt seinen Freundinnen die Stadt."),
    ("Nous ___ une glace à Zoé.", "donner", "donnons", "Wir geben Zoé ein Eis."),
]: conj(6, s, v, a, de)
for ch, de, ex in [
    (["Le", "guide", "montre", "le", "musée", "aux", "touristes."], "Der Führer zeigt den Touristen das Museum.", ["à", "au"]),
    (["Il", "fait", "beau", "et", "la", "mer", "est", "bleue."], "Das Wetter ist schön und das Meer ist blau.", ["bleu", "il"]),
    (["Zoé", "parle", "au", "moniteur."], "Zoé spricht mit dem Betreuer.", ["à", "aux"]),
]: order(6, ch, de, ex)
reading(6, "Le stage de sauvetage", (
    "Pendant les vacances, Max fait un stage de sauvetage à Nice. Le matin, le moniteur explique les exercices aux jeunes. "
    "Ils nagent dans la mer et ils sautent des rochers. L'après-midi, il fait très chaud. Les jeunes sont fatigués, mais contents. "
    "Le dernier jour, Max sauve une petite fille. Sa mère dit un grand merci à Max!"), [
    CH("Où Max fait-il le stage?", ["à Paris", "à Nice", "à Lyon"], 1),
    TF("Le moniteur explique les exercices aux jeunes.", True),
    TF("Les jeunes sont tristes.", False),
    WHO("Il sauve une petite fille.", [0], ["Max", "le moniteur"]),
    SH("Comment sont les jeunes l'après-midi?", "Fatigués, mais contents.", ["fatigu", "content"]),
])
writing(6, "Postkarte aus den Ferien am Meer: Wetter, was du siehst (voir!), was du machst und morgen machen wirst.",
        ["Chère … / Cher …,", "Ici, il fait …", "Je vois …", "Demain, je vais …"],
        [("Wetter: il fait / il pleut", "il fait|il pleut"), ("voir: je vois / on voit …", "\\b(vois|voit|voyons|voyez|voient)\\b"), ("Farbe / Adjektiv", ADJ), ("Gruß: bisous / à bientôt", "bisous|à bientôt|salut|au revoir")], 20)

# ---------------- SQL ----------------
FAM = "51f59ef1-15d5-4de8-97ae-6da18e4b021e"
def q(s): return "'" + s.replace("'", "''") + "'"
out = []
for u, items in sorted(U.items()):
    vals = ",\n".join(f"({q(t)}, {q(json.dumps(d, ensure_ascii=False))}::jsonb, {100 + k})" for k, (t, d) in enumerate(items))
    out.append(f"""insert into orbit.study_items (family_id, deck_id, type, data, sort)
select '{FAM}', d.id, v.t, v.j, v.s from (values
{vals}) v(t, j, s)
cross join lateral (select id from orbit.vocab_decks where family_id = '{FAM}' and book = 'Découvertes 1' and unit_no = {u} and deleted_at is null limit 1) d
where not exists (select 1 from orbit.study_items x where x.deck_id = d.id and x.type = v.t and x.data = v.j);""")
for k in range(0, len(out), 2):
    open(f'bank2_{k // 2}.sql', 'w').write("\n\n".join(out[k:k + 2]))
print({u: len(v) for u, v in U.items()}, sum(len(v) for v in U.values()))
