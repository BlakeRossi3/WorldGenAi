using System.Text;
using Chronicler.Core.Random;

namespace Chronicler.Peoples;

/// <summary>
/// A naming language after Martin O'Leary ("Generating naming languages", mewo2.com): a sound inventory and a syllable
/// shape chosen per language, a spelling for its sounds, and a pool of morphemes that names reuse, so names of one
/// language sound alike and differ from another's. Keyed morphemes give meaning: every name keyed "mountain" carries
/// that language's word for mountain.
/// </summary>
public sealed class NamingLanguage
{
    // Sound inventories, one character per sound (IPA where it matters; A E I O U are marked vowels). Sounds listed twice
    // are heard twice as often: nasals, liquids and open vowels carry most place names.
    private static readonly string[] ConsonantSets = ["ptkbdgmnnllrrsv", "tkdbmmnnllrrsθ", "ptkmnnllrrsʃ", "kgdbmnnlrrvvz", "tkdmmnnllrshw", "bdgmnnlrrsfʃ", "ptkdmnnllrrsʧ", "dkmnnllrrvjθ", "kxdmnnlrrsʃz", "tdgkmnnlrrsfb"];
    private const string Vowels = "aeiouAEIOU";
    private static readonly string[] VowelSets = ["aaeeiou", "aaiiu", "aeiou", "aaeeio", "aaeoou", "aaeeiouA", "aeeiouE", "aaiiuuU", "aeiooO", "aaeiiI"];
    private static readonly string[] FinalSets = ["nrl", "nnrs", "nlrm", "rnθ", "lns", "nrk", "rnd", "nrst"];

    // C consonant, V vowel, L liquid, F final; '?' makes the one before it optional.
    private static readonly string[] Shapes = ["CVF?", "CVF", "C?VF", "CL?VF?", "C?VF?", "CVF?", "CL?VF"];

    private static readonly (char Sound, string[] Spellings)[] Orthography =
    [
        ('ʃ', ["sh"]), ('ʧ', ["ch"]), ('θ', ["th"]), ('x', ["kh"]), ('j', ["y"]), ('k', ["k", "c", "k"]),
        ('A', ["á", "â", "ae"]), ('E', ["é", "ê", "ei"]), ('I', ["í", "ie"]), ('O', ["ó", "ô", "oa"]), ('U', ["ú", "û", "ou"]),
    ];

    // Names of well-known fictional places and houses that a syllable generator could stumble on (CLAUDE.md: worlds
    // are original). Lower case.
    private static readonly HashSet<string> Taken = ["westeros", "essos", "dorne", "braavos", "valyria", "stark", "arryn", "tully", "tyrell", "martell", "lannister", "pentos", "meereen", "lorath", "norvos", "volantis", "tyrosh", "yunkai", "astapor",
        "mordor", "gondor", "rohan", "arda", "arnor", "moria", "erebor", "eriador", "numenor", "lorien", "beleriand", "doriath", "gondolin", "valinor", "sauron", "melkor", "shire", "narnia", "hyrule", "tamriel", "skyrim", "morrowind", "cyrodiil",
        "azeroth", "kalimdor", "lordaeron", "draenor", "faerun", "toril", "krynn", "eberron", "golarion", "roshar", "scadrial", "elantris", "kaladin", "pern", "dune", "arrakis", "caladan", "thedas", "ferelden", "orlais", "tevinter", "rivain", "andor", "illian", "ravka", "novigrad", "temeria", "redania", "cintra", "nilfgaard"];

    // Real countries, cities, rivers and mountains that everyone knows.
    private static readonly HashSet<string> Real = ["rome", "roma", "paris", "london", "berlin", "madrid", "milan", "turin", "genoa", "siena", "pisa", "naples", "vienna", "prague", "dresden", "bonn", "bern", "basel", "geneva", "lyon", "nantes", "lille", "tours", "ghent", "delft", "oslo", "bergen", "malmo", "riga", "kiev", "minsk", "sofia", "athens", "sparta", "corinth", "troy", "malta", "crete",
        "corfu", "samos", "delos", "cairo", "luxor", "tunis", "dakar", "accra", "lagos", "nairobi", "mecca", "medina", "petra", "tyre", "sidon", "basra", "delhi", "agra", "lima", "quito", "miami", "dallas", "denver", "seoul", "busan", "tokyo", "osaka", "kyoto", "nara", "hanoi", "manila", "sumer", "akkad", "assur", "babylon", "susa",
        "iran", "iraq", "oman", "yemen", "syria", "sudan", "mali", "niger", "chad", "kenya", "ghana", "togo", "benin", "gabon", "angola", "india", "nepal", "tibet", "china", "japan", "korea", "laos", "burma", "peru", "chile", "cuba", "haiti", "spain", "france", "italy", "greece", "norway", "sweden", "russia", "poland", "serbia", "samoa", "tonga", "fiji",
        "nile", "tiber", "rhine", "rhone", "loire", "seine", "elbe", "oder", "volga", "danube", "ganges", "indus", "tigris", "jordan", "thames", "severn", "sinai", "etna", "athos", "ararat", "andes", "alps", "asia", "texas", "maine", "nevada", "dover", "kent", "devon", "essex", "wales", "leon", "murcia", "toledo", "malaga", "roman", "norman", "saxon", "slav", "israel", "judea", "sahara"];

    // What nothing should be called: everyday English words and names that these languages could come up with. Lower case.
    private static readonly HashSet<string> Plain = [.. """
        abel aces ache acre adele aero afar aged ages aided aisle akin akron alan alas alba album alec alien alma alone alot also altar alter alto alvin amber amen ames amid amir amos anchor angel anger angie angus animal anime anita anon
        another ante anthem anti anton apes arbor archer arches area arena aria arid ariel arise armed armies armor armour arose arson arthur asean ashes aspen aston avid avon babe babes bacon baden bail bait bake baked baker bale bali
        bandit banged banker banter barber barbie barca bare barge barker barnes baron barton basal base based bases basil basin basis basket bates bath baton bead bean bear bearer beat become began begin begun beige bender bengal benson
        benton berger bernie beta beth bias bible biden bieber bike biker bikes binder binge bingo bite bites blade blades blake blame blames blaze blended blender blinded bloc bloke blonde blur boar boarded boat bogus bolton bomber
        bonded bone bones bono bonus border bore bored boris borne boston both bother bout brace brad brake bran branded brandon bras brat brave bravo brazil bred brenda brendan brethren bribe bribes bridal bride brides brit broad broke
        broken bros broth bruce bruno brutal brute bunker burden burger burke burned burner burton buses bushes buster cabin cable cache cadet caesar cafe cafes cage cages cain cali calves calvin came camel cameo canada cancel cancer
        candid cane canine canon canton canvas cape cara carbon care cared cares cargo carmen carol carson cartel carter carve carved carver casa case cases caste cater cave caves cecil cedar censor census center ceos chain chair chan
        chance chances chanel chapel char charter chase chased chat chem chen cher chester chic chili chin choke choked chores chorus chose chosen chun churches cider cigar cinema circa circus cisco cite cited cites citrus civic civil
        clad clan clara clare clever clinton clive clone clones close closer closes cloth cloud clover coal coat coca cocoa code coded codes cohen cola colder cole colin colon color colored coma combo come comes comet comic comin conan
        conceal condo condom cone cones congo conor consul cope coral core cores corner corpus cosmos costa cougar council cousin cove cover covid crane cranes crate crater crave cried cries crime crimes crises crisis crore cuban cube
        cubic curated cure cured cures curse cursed curtis curve curved curves cute dale dalton dame damian damien damon dana dance danced dancer dances dane danger dani daniel dante dare dared darker darwin data date dated dates dave
        david davis dead deal dean dear death debit debra debut deco decor deli delta demi demo demon demos denied denies denim denis denise dense dental derek desire deter devil dial dice died dies diesel diet digit dime dine diner dino
        dion dire disco dishes diva dive diver dives divine divorce dole domain dome donate done donor donut door dope dora doris dorsal dorset dose doses dove dozen dragon drake drama dramas drawer dried drive driven driver drone drones
        drove drum drunken dual dublin dude dudes duke duncan dunes dustin eaton echo eden edith elder eleven elias elon elsa else elton elves elvis ended enter erase eric erie erik erin ernie eroded ethan ethel ether ethic ethos evan
        even ever evil evolve eyes face faces fade faded fades fail fair faith fake faked falcon false fame famed famine famous fandom farce fare fares fargo farmer faster fatal fate father fear fences fender fetal fetus fiat fiber fibre
        fiesta fifa fife file filed files filter final fine fined finer fines finger fire fired fires fisher fishes flame flare flares flat fled flies float flora flour foam focal focus forbes forbid force forced forces fore forge forged
        formal format formed former forum foster foul four frame frames fran frances francis frantic fraser fred fried fries fringe from frontal fulfil fulton fumes funded fungal fungi fungus fuse fused gabe gail gain gala gale game gamer
        games garde garden gareth garner gases gate gates gave gavin gaza gaze gear gender gene genes genie genome genus german giles gina ginger give given gives glad glance glare glen glide global globe glove glover goal goat goblin
        golden golfer gone gordon gore gorge grad grade grades gram gran grande gras grave grid grieve grim grimes grin grinder grit grove groves guru hail hair hale halo hamas handed hansen hanson hara haram harden harder hare harmed
        haste hate hated hates hath head heal hear heath heir helen hence henderson here herman hero hide hides hike hikes hilton hinder hindi hindu hindus hire hired hires holden holder hole holes holmes home homer homes honda honor
        horses horton hose hostel hotel hour howe human hume humid humor humour hunted hunter iced icon idea idol igor imam inches incur indie indies indo insane intel inter into ipad irene iris iron irwin isil isis isle isles ivan kabul
        kale kane kansas kaplan kara karen karma kate katie keith kerala kernel kevin khan kinda kinder kite kiwi klein kobe korean kramer kris kristen kudos kumar label labor labour lace laden ladies laid lake lakes lama lamar lame lana
        lancaster lance landed lane lanes lanka lankan lara large larger larson laser lashes late later latin latina laura lava lavender layer lead leak lean leaned lebanon lebron legal lego lemon lena lender lenin lenses leslie less
        lester lethal level lever levi levin lewis liam liar libel lied lies life liga like liked likes limbo lime limit limo linda line linear lined linen liner lines linger linked lion lisa listen lite liter litre live lived liver lives
        load loaded loan loaned lobe local logan login logo logos lola lone longer lore lori lose loser loses lotus loud love loved lover loves lowe lower loyal luca lucas luke lulu lumber lumpur luna lunar lunches lure luther mace macro
        madam made madras maga magic magical maher maid mail main make maker makes malawi male males malik malone mama manage mandarin mandela mane manga mango manic manor manu maple mara marcel marched marches marco marcos marcus mare
        margin maria marie marina marine marked marker market marshal martha martin marvel marvin mascot mashed mason master mata mate mater mates math maya mayer mayo mayor maze mead meal mean meat medal medic mega megan melon melvin
        member meme memes memo mental mention mentor menu menus mercer mere meredith merge merged merger merit merkel mesa meta metal meter meth methane method metre metres metric metro meyer mice micro midi mike mile miles milo milton
        mimi mimic mina minded mine mined miner mines mini minor minus minutes miranda mister moan mode model modem modes modi module mole molten mona mono montana monte moral morale moran more moreno morgan mormon moron morse mortal
        mortar morton moses motel moth mother motion moto motor mouth move moved moves mule multi mural murder muse music muster mute muted nadal nadia nail naked name named names nana nano napa napoli nasa nasal nascar natal nate nathan
        nato naval neal near nearer neat neil neither nelson neon nero nerve nerves never newer nice nicer niche nico niece nielsen nigel nike nikon nina nine nirvana nobel noble nobles node nodes nolan none nope nora nordic norma normal
        norton nose noses note noted notes nothin notre noun nova novel nude number nurse nurses oasis oath odor older olga olsen olson omaha omar once ones onset onto open oral orange orbit orchid order organ oscar other otis oval oven
        over owed owen pablo pace pagan page pages paid pain pair paired pale palmer palo pamela panda panel panic papal paper para parcel pardon parked parker parted parties pascal paso pasta paste pastor patel path patrol patron paul
        paved peak pear peas peat pedal pedro penal pence pencil peril permit person pete peter piano piece pier pierce pies pike pile piled piles pilot pine pines pipe piper pipes pistol piston pizza place places plan plane planet
        planted plasma plate plates plato plot plum plus pluto poke pokemon poker polar pole poles polo ponder pope pores portal porter porto pose posed poses postal poster potato pour pres preston price prima primal prime prince princes
        printer prison prom promo prone proper pros prose prosper proton proud proven proves pulse pulses punched punches pune pupil pure purge purse pushed pushes putin race raced racer races rachel radar radio rage rahul raid rail rain
        raises rake ramen ramon ramos random range ranged ranger ranges ranked ransom rapid rare rate rated rates rather rave raven ravi razor read reader real rear rebate rebel recover refer regal regret reid rein relate relic relied
        relies remake renal render rene reno rental rented replies reset resin resume retire retro revive reyes rica rican rice richer riches richie rico ride rider rides rifle rigid rinse riot ripe rise risen rises rita rite rites rival
        river rivera road roam roar robe roberto robes robin robot roche rode rodeo roger role roles romeo ronaldo rope ropes rosa rose rosen roses roster roth rotor rover rowan rowe royal rubin rude rufus rule ruled ruler rules rumor
        rumour rural rushed rushes ruth sacred safe safer saga sage saharan said sail sake salad sale salem sales salman salmon salon salsa same sami sane santa santo santos sara sasha satan satin satire saul savage save saved saves seal
        seam sean seas seat sedan seldom selfie selves semi sense sensed sensor sergei serial serie series sermon serum serve served serves sesame seth seven sewer shade shades shake shaken shakes shale sham shame shane shape shaped
        shapes share shared shares sharia sharma sharon shaun shea shear shed sheldon shelter shelton sheridan sherman shes shia shin shine shines shore shores shorten shorter shot shout shut side sided sides siege silva silver similar
        simon simone since singer sire siren siri sister site sites size sizes soak soar sober soda sofa soho solar sole solid solo solos solve some sonar sonic sore sorted soul sour south sugar sulfur sultan sunset super sure surfer
        surge susan sushi table tablet taco tacos tail take taken takes tale tales talkin tame tamil tampa tandem tango tanker tape taped taper tapes tara target taste tastes tata tate tatum taxi team tear temper tempo tended tender
        tendon tenor tense teresa termed tesco tesla thai than thanked that their them theme themed themes then theo there therein theres thermal these thesis they thin thine thinker thinkin this thomas thor thorne those thou throat
        throne thrones thru thunder thus tidal tide tides tied tier ties tiger tile tiles timber time timed timer times tina tinder tire tired tires titan titus toad token tomas tomato tone toned tones toni tonic topic tore toronto torso
        total tour towed towel tower trace traces trade traded trader trades tram trance transit treble trek trenches tribal tribe tried tries trim triple tristan trout truce truman truth tube tubes tudor tulsa tumor tumour tuna tune
        tuned tunes turbo turned turner tutor uber ucla under undo unit until unto upon urban urge urged urges urine used user uses usher vagina vain vale valid valve valves vance vapor vargas varied varies vase vega vegan vegas veil vein
        vendor venom venus vera verbal verge vernon versa verse verses veteran veto vibe vibes vicar vice video vile vince vine vines viper viral virgil virgin virus visa visas visit vista vita vital vitro viva vivid vivo vocal volvo
        vomit vote voted voter votes vulgar wade wake wakes walter walton wanda wander wanted warden ware warmed warmer warned warner waste wastes water wear weir were werner weston wide wider wiki wilde wilder wilson wine wines winter
        wire wired wires wise wiser with within woke woken woman women wonder wore worked worker worse yale yates year yorker your youth yuan yuri zara zebra zelda zero zion zone zones
        """.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)];

    // What no name may have in it.
    private static readonly string[] Unfit = ["kike", "shit", "anus", "anal", "rape", "nazi", "penis", "semen", "slut", "turd", "arse", "dildo", "negro", "nigr", "dumbo", "server", "homo", "porn", "tits", "fart", "cunt", "bastard"];

    private readonly Pcg32 _rng;
    private readonly string _consonants, _vowels, _finals, _shape;
    private readonly Dictionary<char, string> _spelling = [];
    private readonly int _minSyllables, _maxSyllables;
    private readonly List<string> _morphemes = [];
    private readonly Dictionary<string, string> _keyed = [];
    private readonly HashSet<string> _names = [];

    /// <summary>Invents a language from <paramref name="rng"/>, which it keeps drawing from for names.</summary>
    public NamingLanguage(Pcg32 rng)
    {
        ArgumentNullException.ThrowIfNull(rng);
        _rng = rng;
        _consonants = rng.Pick(ConsonantSets);
        _vowels = rng.Pick(VowelSets);
        _finals = rng.Pick(FinalSets);
        _shape = rng.Pick(Shapes);
        foreach ((char sound, string[] spellings) in Orthography)
        {
            _spelling[sound] = rng.Pick(spellings);
        }
        _minSyllables = rng.NextInt(1, 3);
        _maxSyllables = rng.NextInt(_minSyllables + 1, 4);
    }

    /// <summary>
    /// A new name, capitalized, never one this language gave before or a well-known real or fictional one. With a
    /// <paramref name="key"/> it contains the language's morpheme for that meaning ("mountain", "fire").
    /// </summary>
    public string Name(string? key = null)
    {
        for (int attempt = 0; ; attempt++)
        {
            string sounds = Word(key), name = Spell(sounds);
            if (Allowed(sounds) && name.Length is >= 4 and <= 9 && !Taken.Contains(name) && !Real.Contains(name) && !Plain.Contains(name) && !Unfit.Any(name.Contains) && _names.Add(name) || attempt == 999)
            {
                return char.ToUpperInvariant(name[0]) + name[1..];
            }
        }
    }

    private string Word(string? key)
    {
        int count = _rng.NextInt(_minSyllables, _maxSyllables + 1);
        int keyAt = key is null ? -1 : _rng.NextInt(count);
        var morphemes = new List<string>(count);
        for (int i = 0; i < count; i++)
        {
            string morpheme = Morpheme(i == keyAt ? key : null);
            if (!morphemes.Contains(morpheme))
            {
                morphemes.Add(morpheme); // "Punpun" reads as a stutter, not a name
            }
        }
        return string.Concat(morphemes);
    }

    // Keyed morphemes are fixed per language; others are new, or (more often as the pool grows) reused.
    private string Morpheme(string? key)
    {
        if (key is not null && _keyed.TryGetValue(key, out string? known))
        {
            return known;
        }
        if (key is null && _morphemes.Count > 0 && _rng.NextInt(30 + _morphemes.Count) < _morphemes.Count)
        {
            return _rng.Pick(_morphemes);
        }
        // A small inventory can run out of new syllables; then an old one has to do.
        string morpheme = Syllable();
        for (int i = 0; i < 50 && _morphemes.Contains(morpheme); i++)
        {
            morpheme = Syllable();
        }
        _morphemes.Add(morpheme);
        if (key is not null)
        {
            _keyed[key] = morpheme;
        }
        return morpheme;
    }

    private string Syllable()
    {
        var syllable = new StringBuilder();
        while (true)
        {
            syllable.Clear();
            for (int i = 0; i < _shape.Length; i++)
            {
                if (_shape[i] == '?' || (i + 1 < _shape.Length && _shape[i + 1] == '?' && _rng.Chance(0.5)))
                {
                    continue;
                }
                string sounds = _shape[i] switch
                {
                    'C' => _consonants,
                    'V' => _vowels,
                    'L' => "rl",
                    _ => _finals,
                };
                syllable.Append(sounds[_rng.NextInt(sounds.Length)]);
            }
            if (Allowed(syllable.ToString()))
            {
                return syllable.ToString();
            }
        }
    }

    // What a mouth takes easily, so names read aloud: at most two consonants in a row, and of those only a few before a liquid
    // that opens a syllable, or one that closes a syllable before one it runs into; two vowels in a row only where they glide,
    // and at most one such pair and one marked vowel in a name, and no consonant more than twice.
    private static bool Allowed(string sounds)
    {
        int glides = 0;
        for (int i = 1; i < sounds.Length; i++)
        {
            (char a, char b) = (sounds[i - 1], sounds[i]);
            (bool openA, bool openB) = (Vowels.Contains(a), Vowels.Contains(b));
            glides += openA && openB ? 1 : 0;
            bool easy = (openA, openB) switch
            {
                (true, true) => glides == 1 && (a, b) is ('a', 'i' or 'e' or 'u') or ('e', 'i' or 'a' or 'o') or ('i', 'a' or 'o' or 'e') or ('u', 'a'),
                (false, false) => a != b && (i == 1 || Vowels.Contains(sounds[i - 2])) && (i > 1 ? Runs(a, b) : b is 'r' ? "ptkbdgfθ".Contains(a) : b is 'l' && "pkbgf".Contains(a)),
                _ => true,
            };
            if (!easy)
            {
                return false;
            }
        }
        return sounds.Count(char.IsUpper) <= 1 && sounds.All(c => Vowels.Contains(c) || sounds.Count(other => other == c) <= 2) && (sounds.Length < 2 || Vowels.Contains(sounds[^1]) || Vowels.Contains(sounds[^2]));

        static bool Runs(char a, char b) => a switch
        {
            'r' => !"lhj".Contains(b),
            'l' => !"rhjnʃʧ".Contains(b),
            'n' => "dtkgsvzθʃʧ".Contains(b),
            'm' => "bpr".Contains(b),
            's' => "tkpml".Contains(b),
            _ => b is 'r' ? "ptkbdgfθv".Contains(a) : b is 'l' && "pkbgf".Contains(a),
        };
    }

    private string Spell(string sounds)
    {
        var spelled = new StringBuilder();
        foreach (char sound in sounds)
        {
            spelled.Append(_spelling.TryGetValue(sound, out string? letters) ? letters : sound.ToString());
        }
        return spelled.ToString();
    }
}
