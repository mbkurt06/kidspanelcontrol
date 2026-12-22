# Découvertes 1 — gramer / okuma / yazma soru bankası → SQL
import json

U = {}  # unit_no -> list of (type, data)
def add(u, t, d): U.setdefault(u, []).append((t, d))

def conj(u, sentence, verb, answer, de=None, alts=None):
    add(u, 'conj', {k: v for k, v in dict(sentence=sentence, verb=verb, answer=answer, de=de, alts=alts).items() if v})

def order(u, chunks, de, extra=None):
    add(u, 'order', {k: v for k, v in dict(chunks=chunks, answer=' '.join(chunks), de=de, extra=extra).items() if v})

def adjtable(u, base, forms, de):
    add(u, 'adjtable', dict(base=base, forms=forms, de=de))

def adjagree(u, before, after, base, answer, pos=None, de=None):
    # pos: "before" = sıfat isimden önce, "after" = isimden sonra, None = yüklem (est/sont ___)
    add(u, 'adjagree', {k: v for k, v in dict(before=before, after=after, base=base, answer=answer, pos=pos, de=de).items() if v is not None})

def reading(u, title, text, questions):
    add(u, 'reading', dict(title=title, text=text, questions=questions))

def writing(u, prompt, hints, checks, min_words=15):
    add(u, 'writing', dict(prompt=prompt, hints=hints, checks=checks, min_words=min_words))

WHO = lambda q, ans, opts: dict(type='who', q=q, options=opts, answer=ans)
TF = lambda q, ans: dict(type='tf', q=q, answer=ans)
CH = lambda q, opts, ans: dict(type='choice', q=q, options=opts, answer=ans)
SH = lambda q, answer, keywords: dict(type='short', q=q, answer=answer, keywords=keywords)

# ---------------- Unité 1 · Bonjour Paris! (être, un/une, le/la, s'appeler, Qui est-ce?) ----------------
for s, a, de in [
    ("Je ___ Léo. Et toi?", "suis", "Ich bin Léo."),
    ("Tu ___ de Paris?", "es", "Bist du aus Paris?"),
    ("Voilà Emma. Elle ___ en sixième.", "est", "Sie ist in der sechsten Klasse."),
    ("Nous ___ dans la cour.", "sommes", "Wir sind auf dem Schulhof."),
    ("Vous ___ les copains de Léo?", "êtes", "Seid ihr Léos Freunde?"),
    ("Malika et Max ___ au collège.", "sont", "Malika und Max sind in der Schule."),
    ("C' ___ qui? — C'est Lola.", "est", "Wer ist das?"),
    ("Moi, je ___ nouveau ici.", "suis", "Ich bin neu hier."),
]: conj(1, s, "être", a, de)
for s, a, de in [
    ("Comment tu t'___? — Je m'appelle Lola.", "appelles", "Wie heißt du?"),
    ("Il s'___ Max.", "appelle", "Er heißt Max."),
    ("Elles s'___ Emma et Lucie.", "appellent", "Sie heißen Emma und Lucie."),
]: conj(1, s, "s'appeler", a, de)
order(1, ["Je", "m'appelle", "Lola", "et", "j'habite", "à", "Paris."], "Ich heiße Lola und wohne in Paris.", ["la", "suis"])
order(1, ["Qui", "est-ce?", "—", "C'est", "le", "copain", "de", "Max."], "Wer ist das? — Das ist Max' Freund.", ["la", "un"])
order(1, ["Voilà", "une", "photo", "de", "la", "classe."], "Hier ist ein Foto von der Klasse.", ["le", "un"])
order(1, ["Tu", "es", "en", "sixième", "aussi?"], "Bist du auch in der sechsten Klasse?", ["est", "la"])
order(1, ["Salut!", "Ça", "va?", "—", "Oui,", "ça", "va", "bien."], "Hallo! Wie geht's? — Ja, gut.", ["est"])
reading(1, "Au collège", (
    "Bonjour! Je m'appelle Léo et j'ai onze ans. Je suis en sixième au collège Voltaire, à Paris. "
    "Voilà ma copine Lola. Elle est nouvelle dans la classe. Elle est de Lyon. "
    "Et voilà Max, c'est le copain de Lola. Max est sympa, mais il est souvent en retard! "
    "Le prof de français, c'est Monsieur Martin. Il est super."), [
    TF("Léo est en sixième.", True),
    TF("Lola est de Paris.", False),
    CH("Qui est souvent en retard?", ["Léo", "Lola", "Max"], 2),
    CH("Qui est le prof de français?", ["Monsieur Martin", "Max", "Léo"], 0),
    SH("Comment s'appelle le collège?", "Le collège Voltaire.", ["voltaire"]),
])
writing(1, "Stell dich vor: Name, Alter, Wohnort, Klasse und ein Freund / eine Freundin.",
        ["Je m'appelle …", "J'ai … ans.", "J'habite à …", "Voilà mon copain / ma copine …"],
        [dict(label="Name: Je m'appelle …", re="je m'appelle|je m’appelle"),
         dict(label="Wohnort: J'habite à …", re="j'habite|j’habite"),
         dict(label="être: je suis / il est / elle est", re="\\b(suis|est|sommes|sont)\\b"),
         dict(label="un / une / le / la", re="\\b(un|une|le|la)\\b")], 12)

# ---------------- Unité 2 · Les copains et les activités (-er fiilleri, avoir, les/des, ne…pas) ----------------
for s, v, a, de in [
    ("J'___ le foot.", "aimer", "aime", "Ich mag Fußball."),
    ("Tu ___ de la guitare?", "jouer", "joues", "Spielst du Gitarre?"),
    ("Max ___ la télé le soir.", "regarder", "regarde", "Max sieht abends fern."),
    ("Nous ___ dans le parc.", "jouer", "jouons", "Wir spielen im Park."),
    ("Vous ___ la musique?", "écouter", "écoutez", "Hört ihr Musik?"),
    ("Les filles ___ ensemble.", "chanter", "chantent", "Die Mädchen singen zusammen."),
    ("Lola ___ une BD.", "chercher", "cherche", "Lola sucht einen Comic."),
    ("Nous ___ beaucoup de sport.", "aimer", "aimons", "Wir mögen viel Sport."),
    ("J'___ un chat et un chien.", "avoir", "ai", "Ich habe eine Katze und einen Hund."),
    ("Tu ___ un portable?", "avoir", "as", "Hast du ein Handy?"),
    ("Ils ___ des copains sympas.", "avoir", "ont", "Sie haben nette Freunde."),
    ("Nous ___ cours de maths.", "avoir", "avons", "Wir haben Mathe."),
]: conj(2, s, v, a, de)
order(2, ["Le", "mercredi,", "Max", "joue", "au", "foot", "avec", "ses", "copains."], "Mittwochs spielt Max mit seinen Freunden Fußball.", ["à", "la"])
order(2, ["Je", "n'aime", "pas", "le", "rap."], "Ich mag keinen Rap.", ["ne", "la"])
order(2, ["Vous", "écoutez", "de", "la", "musique", "ensemble?"], "Hört ihr zusammen Musik?", ["écoute", "le"])
order(2, ["Les", "filles", "regardent", "des", "photos."], "Die Mädchen schauen Fotos an.", ["regarde", "un"])
order(2, ["Tu", "as", "un", "frère", "ou", "une", "sœur?"], "Hast du einen Bruder oder eine Schwester?", ["a", "la"])
reading(2, "Le mercredi après-midi", (
    "Le mercredi après-midi, Emma n'a pas cours. Elle joue au tennis avec sa copine Lucie. "
    "Après, elles écoutent de la musique chez Lucie. Lucie adore le rock, mais Emma préfère le rap. "
    "Le frère d'Emma, Hugo, joue au foot dans le parc avec ses copains. Il n'aime pas le tennis. "
    "Le soir, toute la famille regarde un film à la télé."), [
    TF("Le mercredi après-midi, Emma a cours.", False),
    WHO("Elle adore le rock.", [1], ["Emma", "Lucie", "Hugo"]),
    WHO("Il joue au foot.", [2], ["Emma", "Lucie", "Hugo"]),
    WHO("Elle préfère le rap.", [0], ["Emma", "Lucie", "Hugo"]),
    SH("Qu'est-ce que la famille fait le soir?", "Elle regarde un film à la télé.", ["film", "télé"]),
])
writing(2, "Was machst du gern in deiner Freizeit? Schreibe 3–4 Sätze (Aktivitäten, Freunde, was du nicht magst).",
        ["J'aime …", "Je joue au / à la …", "Je n'aime pas …", "Le mercredi, …"],
        [dict(label="-er fiili: aime / joue / regarde …", re="\\b(aime|joue|regarde|écoute|chante|danse|cherche)\\b"),
         dict(label="Olumsuz: ne … pas / n' … pas", re="\\bn'|\\bne\\b.*\\bpas\\b|n’"),
         dict(label="jouer au / à la", re="jou\\w* (au|à la|à l'|du|de la)"),
         dict(label="Zaman: le mercredi / le soir …", re="le (lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|soir|matin|week-end)")], 15)

# ---------------- Unité 3 · L'anniversaire de Jules (avoir, mon/ma/mes, son/sa/ses, quel âge, dates) ----------------
for s, v, a, de in [
    ("Jules ___ douze ans aujourd'hui.", "avoir", "a", "Jules wird heute zwölf."),
    ("Tu ___ quel âge?", "avoir", "as", "Wie alt bist du?"),
    ("Vous ___ un cadeau pour Jules?", "avoir", "avez", "Habt ihr ein Geschenk für Jules?"),
    ("Mes grands-parents ___ une maison à Fontainebleau.", "avoir", "ont", "Meine Großeltern haben ein Haus in Fontainebleau."),
    ("Nous ___ peur dans l'arbre.", "avoir", "avons", "Wir haben Angst auf dem Baum."),
    ("Jules ___ son anniversaire en famille.", "fêter", "fête", "Jules feiert seinen Geburtstag mit der Familie."),
    ("Ils ___ à Fontainebleau.", "habiter", "habitent", "Sie wohnen in Fontainebleau."),
    ("Nous ___ le gâteau ensemble.", "manger", "mangeons", "Wir essen den Kuchen zusammen."),
    ("J'___ mes copains à la fête.", "inviter", "invite", "Ich lade meine Freunde zum Fest ein."),
    ("Vous ___ les bougies?", "compter", "comptez", "Zählt ihr die Kerzen?"),
]: conj(3, s, v, a, de)
order(3, ["C'est", "quand,", "ton", "anniversaire?"], "Wann hast du Geburtstag?", ["ta", "tes"])
order(3, ["Mon", "anniversaire,", "c'est", "le", "dix", "novembre."], "Mein Geburtstag ist am zehnten November.", ["ma", "la"])
order(3, ["Jules", "embrasse", "sa", "grand-mère", "et", "son", "grand-père."], "Jules umarmt seine Großmutter und seinen Großvater.", ["ses", "ma"])
order(3, ["Voilà", "mes", "parents", "et", "ma", "petite", "sœur."], "Das sind meine Eltern und meine kleine Schwester.", ["mon", "ses"])
order(3, ["Lola", "a", "un", "cadeau", "pour", "Jules."], "Lola hat ein Geschenk für Jules.", ["une", "est"])
order(3, ["Tu", "as", "quel", "âge?", "—", "J'ai", "onze", "ans."], "Wie alt bist du? — Ich bin elf.", ["suis", "es"])
reading(3, "La fête de Jules", (
    "Aujourd'hui, c'est l'anniversaire de Jules. Il a douze ans. La fête est chez ses grands-parents à Fontainebleau. "
    "Ses parents, sa belle-mère Sophie et sa petite sœur Alice sont là. Lola est aussi invitée. "
    "Le cadeau de Lola, c'est une casquette. Ses parents offrent un baudrier et une corde pour l'escalade. "
    "Après le gâteau, Alice monte dans l'arbre, mais elle a peur. Jules monte aussi et il aide sa sœur."), [
    CH("Quel âge a Jules?", ["onze ans", "douze ans", "treize ans"], 1),
    CH("Où est la fête?", ["à Paris", "chez Lola", "chez ses grands-parents"], 2),
    WHO("Elle a peur dans l'arbre.", [1], ["Lola", "Alice", "Sophie"]),
    TF("Le cadeau de Lola, c'est un livre.", False),
    SH("Qu'est-ce que Jules a pour l'escalade?", "Un baudrier et une corde.", ["baudrier", "corde"]),
])
writing(3, "Schreibe eine kurze Einladung zu deinem Geburtstag (Datum, Ort, was ihr macht).",
        ["Salut …!", "Mon anniversaire, c'est le …", "La fête est chez …", "On mange … / On joue …"],
        [dict(label="Tarih: le … (janvier, février …)", re="le \\w+ (janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)"),
         dict(label="mon / ma / mes", re="\\b(mon|ma|mes)\\b"),
         dict(label="Yer: chez … / à …", re="\\bchez\\b|\\bà \\w+"),
         dict(label="Aktivite fiili", re="\\b(mange\\w*|jou\\w*|fêt\\w*|invit\\w*|danse\\w*|écout\\w*)\\b")], 15)

# ---------------- Unité 4 · Une journée de surprises (aller, faire, ne…pas, au/à la, l'heure, pouvoir) ----------------
for s, v, a, de in [
    ("Je ___ au collège en bus.", "aller", "vais", "Ich fahre mit dem Bus zur Schule."),
    ("Tu ___ au cinéma samedi?", "aller", "vas", "Gehst du am Samstag ins Kino?"),
    ("Lola ___ à la piscine.", "aller", "va", "Lola geht ins Schwimmbad."),
    ("On y ___ ensemble!", "aller", "va", "Wir gehen zusammen hin!"),
    ("Vous ___ à la cantine?", "aller", "allez", "Geht ihr in die Kantine?"),
    ("Les élèves ___ au CDI.", "aller", "vont", "Die Schüler gehen ins CDI."),
    ("Qu'est-ce que tu ___ après les cours?", "faire", "fais", "Was machst du nach dem Unterricht?"),
    ("Elles ___ des dessins super.", "faire", "font", "Sie machen super Zeichnungen."),
    ("Nous ___ du théâtre.", "faire", "faisons", "Wir spielen Theater."),
    ("Vous ___ des trucs comme ça au club?", "faire", "faites", "Macht ihr so etwas in der AG?"),
    ("Je ne ___ pas ici.", "rester", "reste", "Ich bleibe nicht hier."),
    ("La mère de Lola ___ enfin le concert.", "quitter", "quitte", "Lolas Mutter verlässt endlich das Konzert."),
]: conj(4, s, v, a, de)
order(4, ["Je", "ne", "reste", "pas", "ici."], "Ich bleibe nicht hier.", ["n'", "la"])
order(4, ["On", "va", "au", "concert?", "C'est", "gratuit."], "Gehen wir zum Konzert? Es ist kostenlos.", ["à", "la"])
order(4, ["Tom", "est", "à", "l'arrêt", "de", "bus."], "Tom ist an der Bushaltestelle.", ["au", "la"])
order(4, ["Après", "les", "cours,", "nous", "allons", "à", "la", "piscine."], "Nach dem Unterricht gehen wir ins Schwimmbad.", ["au", "vont"])
order(4, ["Tu", "es", "libre", "mercredi?", "—", "Non,", "je", "n'ai", "pas", "le", "temps."], "Hast du Mittwoch Zeit? — Nein, ich habe keine Zeit.", ["ne", "suis"])
order(4, ["Il", "est", "huit", "heures", "et", "quart."], "Es ist Viertel nach acht.", ["demie", "moins"])
reading(4, "Une journée de Tom", (
    "Le matin, Tom est encore au lit à sept heures et demie. Vite! Le bus arrive à huit heures moins le quart. "
    "Au collège, il a cours de maths et d'allemand. À midi, il mange à la cantine avec Lola. "
    "L'après-midi, il n'a pas cours. Il va au CDI pour faire ses devoirs. "
    "À quatre heures, Lola propose d'aller au concert dans la cour. C'est gratuit! Tom n'a pas envie, il préfère rentrer."), [
    CH("À quelle heure arrive le bus?", ["à sept heures et demie", "à huit heures moins le quart", "à midi"], 1),
    TF("À midi, Tom mange à la maison.", False),
    CH("Où va Tom l'après-midi?", ["au CDI", "à la piscine", "au cinéma"], 0),
    WHO("Elle propose d'aller au concert.", [1], ["Tom", "Lola"]),
    SH("Pourquoi Tom ne va pas au concert?", "Il n'a pas envie, il préfère rentrer.", ["envie", "rentrer"]),
])
writing(4, "Beschreibe deinen Mittwoch: Uhrzeiten, wohin du gehst, was du machst und was du nicht machst.",
        ["Le matin, à … heures, …", "Je vais au / à la …", "Je fais …", "Je n'ai pas …"],
        [dict(label="Saat: à … heures", re="à \\w+ heures?|midi|minuit"),
         dict(label="aller: vais / va / allons …", re="\\b(vais|vas|va|allons|allez|vont)\\b"),
         dict(label="au / à la / à l'", re="\\b(au|à la|à l'|aux)\\b"),
         dict(label="Olumsuz: ne … pas", re="\\bn'|\\bne\\b|n’")], 20)

# ---------------- Unité 5 · Le spectacle va commencer (prendre, aller + infinitif, est-ce que, combien) ----------------
for s, v, a, de in [
    ("Moi, je ___ une eau.", "prendre", "prends", "Ich nehme ein Wasser."),
    ("Tu ___ un jus de fruits?", "prendre", "prends", "Nimmst du einen Fruchtsaft?"),
    ("Florian ___ la place de Max.", "prendre", "prend", "Florian nimmt Max' Platz ein."),
    ("Nous ___ deux crêpes, s'il vous plaît.", "prendre", "prenons", "Wir nehmen zwei Crêpes, bitte."),
    ("Vous ___ un café?", "prendre", "prenez", "Nehmen Sie einen Kaffee?"),
    ("Les filles ___ l'escalier.", "prendre", "prennent", "Die Mädchen nehmen die Treppe."),
    ("Je ne ___ pas.", "comprendre", "comprends", "Ich verstehe nicht."),
    ("Ils ___ des billets.", "acheter", "achètent", "Sie kaufen Eintrittskarten."),
    ("J'___ ma copine.", "appeler", "appelle", "Ich rufe meine Freundin an."),
    ("Nous ___ Florian.", "appeler", "appelons", "Wir rufen Florian an."),
    ("Ils ___ faire ça demain.", "aller (futur composé)", "vont", "Sie werden das morgen machen."),
    ("Nous ___ raconter la fin de l'histoire.", "aller (futur composé)", "allons", "Wir werden das Ende der Geschichte erzählen."),
]: conj(5, s, v, a, de)
order(5, ["Est-ce", "qu'il", "est", "malade?"], "Ist er krank?", ["est-il", "elle"])
order(5, ["Qui", "va", "filmer", "notre", "pièce?"], "Wer wird unser Stück filmen?", ["vont", "nos"])
order(5, ["L'eau", "coûte", "un", "euro", "vingt."], "Das Wasser kostet einen Euro zwanzig.", ["coûtent", "une"])
order(5, ["Ils", "vont", "faire", "ça", "ce", "soir."], "Sie werden das heute Abend machen.", ["va", "font"])
order(5, ["Pardon?", "C'est", "combien?"], "Wie bitte? Wie viel kostet das?", ["quand", "est"])
order(5, ["Est-ce", "que", "tu", "as", "soif?"], "Hast du Durst?", ["es", "qu'"])
for b, af, base, ans, pos, de in [
    ("Le spectacle est un", "succès.", "grand", "grand", "before", "ein großer Erfolg"),
    ("C'est une", "idée.", "bon", "bonne", "before", "eine gute Idee"),
    ("Florian est", ".", "malade", "malade", None, "krank"),
    ("Les actrices sont", ".", "content", "contentes", None, "zufrieden"),
]: adjagree(5, b, af, base, ans, pos, de)
reading(5, "Le trac de Florian", (
    "Ce soir, la classe de Max joue la pièce «Le garçon sans voix». Florian joue le rôle du garçon. "
    "Mais à sept heures, Florian n'est pas là. Est-ce qu'il est malade? Les acteurs ont le trac. "
    "Enfin, Florian arrive avec son père. Le spectacle commence et tout le monde écoute. "
    "Après la pièce, les gens achètent des crêpes et des boissons à la buvette. Une crêpe coûte deux euros."), [
    CH("Quel rôle joue Florian?", ["le garçon sans voix", "le prof", "le père"], 0),
    TF("À sept heures, Florian est là.", False),
    CH("Avec qui arrive Florian?", ["avec sa mère", "avec son père", "avec Max"], 1),
    SH("Combien coûte une crêpe?", "Elle coûte deux euros.", ["deux", "2"]),
    TF("Après la pièce, les gens achètent des boissons.", True),
])
writing(5, "Du bist an der Buvette nach dem Spectacle. Schreibe einen kleinen Dialog (bestellen, Preis fragen, bezahlen).",
        ["Bonjour, je voudrais …", "Je prends …", "C'est combien?", "Ça fait … euros."],
        [dict(label="Sipariş: je voudrais / je prends", re="je voudrais|je prends|prenons|prenez"),
         dict(label="Fiyat: c'est combien / ça fait / coûte", re="combien|ça fait|co[uû]te"),
         dict(label="Rakam + euro", re="euros?"),
         dict(label="Nezaket: s'il vous plaît / merci", re="s'il vous plaît|s’il vous plaît|merci")], 15)

# ---------------- Unité 6 · Trois jours à Nice! (sıfatlar, voir, hava, à + COI, yer edatları) ----------------
for s, a, de in [
    ("Les filles, vous ___ Flacky?", "voyez", "Mädchen, seht ihr Flacky?"),
    ("Non, je ne ___ pas Flacky.", "vois", "Nein, ich sehe Flacky nicht."),
    ("Tu ne ___ pas le petit rocher?", "vois", "Siehst du den kleinen Felsen nicht?"),
    ("Là où nous sommes, nous ___ mal les rochers.", "voyons", "Von hier aus sehen wir die Felsen schlecht."),
    ("Ils cherchent, mais ils ne ___ pas la famille de Flacky.", "voient", "Sie suchen, aber sehen Flackys Familie nicht."),
    ("Jules arrive à côté des rochers, alors il ___ Flacky.", "voit", "Jules kommt bei den Felsen an, also sieht er Flacky."),
    ("Je ___ un dauphin!", "vois", "Ich sehe einen Delfin!"),
    ("Regardez, on ___ la mer!", "voit", "Schaut, man sieht das Meer!"),
]: conj(6, s, "voir", a, de)
for s, v, a, de in [
    ("Max ___ une visite aux filles.", "proposer", "propose", "Max schlägt den Mädchen eine Besichtigung vor."),
    ("Le moniteur ___ un exercice aux élèves.", "expliquer", "explique", "Der Betreuer erklärt den Schülern eine Übung."),
    ("Max et Lola ___ leur ville à Zoé.", "montrer", "montrent", "Max und Lola zeigen Zoé ihre Stadt."),
    ("Nous ___ dans la mer.", "nager", "nageons", "Wir schwimmen im Meer."),
    ("Il ___ beau aujourd'hui.", "faire", "fait", "Heute ist schönes Wetter."),
]: conj(6, s, v, a, de)
for base, forms, de in [
    ("grand", ["grand", "grande", "grands", "grandes"], "groß"),
    ("petit", ["petit", "petite", "petits", "petites"], "klein"),
    ("long", ["long", "longue", "longs", "longues"], "lang"),
    ("bon", ["bon", "bonne", "bons", "bonnes"], "gut"),
    ("malade", ["malade", "malade", "malades", "malades"], "krank"),
    ("blanc", ["blanc", "blanche", "blancs", "blanches"], "weiß"),
    ("gris", ["gris", "grise", "gris", "grises"], "grau"),
    ("content", ["content", "contente", "contents", "contentes"], "zufrieden"),
    ("joli", ["joli", "jolie", "jolis", "jolies"], "hübsch"),
    ("mauvais", ["mauvais", "mauvaise", "mauvais", "mauvaises"], "schlecht"),
    ("vert", ["vert", "verte", "verts", "vertes"], "grün"),
    ("bleu", ["bleu", "bleue", "bleus", "bleues"], "blau"),
    ("fatigué", ["fatigué", "fatiguée", "fatigués", "fatiguées"], "müde"),
    ("gratuit", ["gratuit", "gratuite", "gratuits", "gratuites"], "kostenlos"),
]: adjtable(6, base, forms, de)
for b, af, base, ans, pos, de in [
    ("Regardez, on voit des", "dauphins là-bas!", "grand", "grands", "before", "große Delfine"),
    ("Vite, prenez des", "photos!", "joli", "jolies", "before", "schöne Fotos"),
    ("Avec la", "mer, ça va être super!", "bleu", "bleue", "after", "das blaue Meer"),
    ("Ils voient des dauphins derrière les", "rochers.", "gris", "gris", "after", "die grauen Felsen"),
    ("Il y a aussi des", "bateaux.", "petit", "petits", "before", "kleine Boote"),
    ("avec des", "couleurs!", "intéressant", "intéressantes", "after", "interessante Farben"),
    ("Ce sont des", "bateaux.", "bizarre", "bizarres", "after", "seltsame Boote"),
    ("Ce sont les rochers de la", "plage de Nice.", "grand", "grande", "before", "der große Strand"),
    ("Tu es une", "fille.", "fatigué", "fatiguée", "after", "ein müdes Mädchen"),
    ("C'est une", "blague.", "mauvais", "mauvaise", "before", "ein schlechter Witz"),
    ("C'est une", "visite.", "gratuit", "gratuite", "after", "ein kostenloser Besuch"),
    ("Voilà des", "touristes.", "content", "contents", "after", "zufriedene Touristen"),
    ("La mer est", ".", "bleu", "bleue", None, "Das Meer ist blau."),
    ("Le soleil est", ".", "jaune", "jaune", None, "Die Sonne ist gelb."),
    ("Les dauphins sont", ".", "gris", "gris", None, "Die Delfine sind grau."),
    ("Les palmiers sont", ".", "vert", "verts", None, "Die Palmen sind grün."),
    ("J'habite dans une maison", ".", "blanc", "blanche", None, "ein weißes Haus"),
    ("Nice est une", "ville.", "grand", "grande", "before", "eine große Stadt"),
]: adjagree(6, b, af, base, ans, pos, de)
for ch, de, ex in [
    (["Sa", "grand-mère", "demande", "quelque", "chose", "au", "garçon."], "Seine Großmutter fragt den Jungen etwas.", ["à", "le"]),
    (["Le", "monsieur", "propose", "un", "tour", "en", "bateau", "à", "ses", "enfants."], "Der Herr schlägt seinen Kindern eine Bootstour vor.", ["aux", "au"]),
    (["La", "dame", "achète", "un", "jeu", "vidéo", "intéressant."], "Die Dame kauft ein interessantes Videospiel.", ["à", "intéressante"]),
    (["Les", "gens", "parlent", "à", "un", "perroquet", "bizarre."], "Die Leute sprechen mit einem seltsamen Papagei.", ["au", "bizarres"]),
    (["L'équipe", "montre", "les", "grands", "dauphins", "aux", "touristes."], "Das Team zeigt den Touristen die großen Delfine.", ["à", "au"]),
    (["Papa", "présente", "un", "bon", "restaurant", "à", "son", "frère."], "Papa stellt seinem Bruder ein gutes Restaurant vor.", ["au", "bonne"]),
    (["Elle", "donne", "une", "glace", "à", "Zoé."], "Sie gibt Zoé ein Eis.", ["au", "la"]),
    (["La", "grand-mère", "demande", "des", "glaces", "au", "vendeur."], "Die Großmutter bittet den Verkäufer um Eis.", ["à", "aux"]),
    (["Le", "moniteur", "explique", "un", "exercice", "aux", "élèves."], "Der Betreuer erklärt den Schülern eine Übung.", ["à", "au"]),
    (["Il", "y", "a", "des", "dauphins", "près", "du", "bateau."], "Da sind Delfine nahe beim Boot.", ["de", "de la"]),
    (["La", "cantine", "est", "à", "gauche", "de", "l'entrée."], "Die Kantine ist links vom Eingang.", ["du", "à la"]),
    (["Après", "le", "retour,", "les", "jeunes", "sont", "fatigués."], "Nach der Rückkehr sind die Jugendlichen müde.", ["fatigué", "la"]),
]: order(6, ch, de, ex)
reading(6, "Max à Nice", (
    "Coucou! Je suis à Nice avec mes parents. Il fait beau et très chaud, mais parfois, il y a du vent. "
    "Nous habitons dans une petite maison blanche sur la colline. Pour monter, il y a un grand escalier. Papa prend l'ascenseur, il est fatigué! "
    "Le matin, on fait un tour à vélo sur la promenade. L'après-midi, on va à la plage. Ma sœur nage dans la mer, mais moi, je saute des rochers. "
    "Aïe! Je pose le pied sur un oursin, ça fait très mal! "
    "Maman propose de visiter un musée, mais papa n'a pas envie. Demain, on va faire une sortie en bateau pour voir les dauphins. "
    "J'adore Nice, c'est une ville super!"), [
    TF("À Nice, il pleut beaucoup.", False),
    WHO("Il prend l'ascenseur.", [1], ["Max", "le père", "la mère"]),
    WHO("Elle propose de visiter un musée.", [2], ["Max", "le père", "la mère"]),
    WHO("Il saute des rochers.", [0], ["Max", "le père", "la mère"]),
    CH("Où habite la famille?", ["dans un grand appartement", "dans une petite maison blanche", "à l'hôtel"], 1),
    SH("Qu'est-ce qui fait mal?", "Le pied, à cause d'un oursin.", ["oursin", "pied"]),
    SH("Qu'est-ce que la famille va faire demain?", "Une sortie en bateau pour voir les dauphins.", ["bateau", "dauphins"]),
])
reading(6, "Une journée à la mer", (
    "Aujourd'hui, Zoé, Max et Lola vont à la plage. Le soleil est jaune et la mer est bleue. "
    "Max va faire un stage de sauvetage. Le moniteur explique un exercice aux jeunes. Après l'exercice, ils sont fatigués. "
    "Zoé et Lola prennent des photos des palmiers. Puis, elles mangent une glace. La grand-mère de Max donne une glace à Zoé. "
    "Le soir, il fait mauvais et la mer est grise. Les amis rentrent à la maison."), [
    CH("Qui fait un stage de sauvetage?", ["Zoé", "Max", "Lola"], 1),
    TF("Après l'exercice, les jeunes sont fatigués.", True),
    WHO("Elles prennent des photos.", [0, 1], ["Zoé", "Lola", "Max"]),
    CH("Le soir, la mer est …", ["bleue", "verte", "grise"], 2),
    SH("Qui donne une glace à Zoé?", "La grand-mère de Max.", ["grand-mère"]),
])
writing(6, "Instagram: Du verbringst drei Tage in Nizza. Schreibe einen Post für heute: Ort, Aktivität, Wetter und Adjektive (Farben!).",
        ["Aujourd'hui, …", "Ici, il fait … / il y a du vent", "Voilà la … mer / les … palmiers", "Je nage / je visite / je mange …"],
        [dict(label="Başlangıç: Aujourd'hui / Ici / Voilà", re="aujourd'hui|aujourd’hui|\\bici\\b|voilà"),
         dict(label="Hava: il fait … / il pleut / il y a du vent", re="il fait|il pleut|il y a du (vent|soleil)"),
         dict(label="Aktivite fiili (nage, visite, mange …)", re="\\b(nag\\w+|visit\\w+|mang\\w+|regard\\w+|prends|prend|fais|fait|vais|va|jou\\w+)\\b"),
         dict(label="Renk / sıfat (bleu, grande, blanche …)", re="\\b(bleue?s?|verte?s?|grise?s?|blanc|blanche|jaunes?|rouges?|noire?s?|grande?s?|petite?s?|jolie?s?|belle|beau|super|chaud|moderne)\\b")], 20)
writing(6, "Du suchst den Weg in Nizza. Beschreibe, wo die Dinge sind (près de, à côté de, devant, derrière, à gauche/à droite de).",
        ["La plage est près de …", "Le musée est à côté du …", "À gauche de la gare, il y a …"],
        [dict(label="Yer edatı: près de / à côté de / devant / derrière / à gauche de", re="près d|à côté d|devant|derrière|à gauche d|à droite d|entre|sous|sur"),
         dict(label="de + le = du / de la / de l'", re="\\b(du|de la|de l'|des)\\b"),
         dict(label="il y a", re="il y a"),
         dict(label="Bina / yer (plage, gare, musée, restaurant …)", re="plage|gare|musée|restaurant|église|château|maison|ville")], 15)

# ---------------- Module · À la découverte de Paris (okuma) ----------------
reading(7, "Clément à Paris", (
    "Clément est le cousin de Lola. Il habite à Lyon, mais aujourd'hui, il est à Paris pour la première fois. "
    "Lola va chercher son cousin à la station de métro. D'abord, ils vont à la tour Eiffel, le symbole de Paris. "
    "En haut, la vue est super! Après, ils prennent le métro pour aller à Notre-Dame. À pied, c'est trop loin. "
    "Le soir, Clément est fatigué, mais il est content. Il a envie de tout voir!"), [
    CH("Où habite Clément?", ["à Paris", "à Lyon", "à Nice"], 1),
    TF("Clément est à Paris pour la première fois.", True),
    CH("Où vont-ils d'abord?", ["à Notre-Dame", "à la tour Eiffel", "au musée"], 1),
    SH("Comment vont-ils à Notre-Dame?", "Ils prennent le métro.", ["métro"]),
    TF("Le soir, Clément n'est pas content.", False),
])

# ---------------- SQL ----------------
FAM = "51f59ef1-15d5-4de8-97ae-6da18e4b021e"
def q(s): return "'" + s.replace("'", "''") + "'"
out = []
for u, items in sorted(U.items()):
    vals = ",\n".join(f"({q(t)}, {q(json.dumps(d, ensure_ascii=False))}::jsonb, {k})" for k, (t, d) in enumerate(items))
    out.append(f"""insert into orbit.study_items (family_id, deck_id, type, data, sort)
select '{FAM}', d.id, v.t, v.j, v.s from (values
{vals}) v(t, j, s)
cross join lateral (select id from orbit.vocab_decks where family_id = '{FAM}' and book = 'Découvertes 1' and unit_no = {u} and deleted_at is null limit 1) d
where not exists (select 1 from orbit.study_items x where x.deck_id = d.id and x.type = v.t and x.data = v.j);""")
open('bank.sql', 'w').write("\n\n".join(out))
print({u: len(v) for u, v in U.items()}, sum(len(v) for v in U.values()))
