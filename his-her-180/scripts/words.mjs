// Words for the passwords that both books begin with, see newKeys() in upload.mjs: short ones that are easy to read, to
// spell and to type on a phone, and that everyone likes to get. There are 1,024 of them, so each word that is drawn
// makes a password a thousand times harder to guess.

export const WORDS = `
acorn active agile airport alert almond amber amuse anchor answer anthem apple apricot apron aqua arch arena arrive
arrow artist ask attic author autumn avenue awake badge bagel bake baker bakery balance ball ballet balloon bamboo
banana band banjo bank banner barley barn basil basket battery beach beads bear beat begin bell bench berry bicycle
bike bird bison blanket blend blink block bloom blossom blue boat bold bonus book boots border borrow bottle bounce
bowl box branch brave bread breeze brick bridge bright bring bronze brook broom brunch brush bubble bucket buckle
build bundle bus bush butter button cabin cable cactus cake call calm camel camera camp campus canal canary candle
candy canvas canyon captain car carpet carrot carry carve cashew castle cat catch cave celery chair chalk chance
chapter charm chart chase chat cheer cheese chef cherry choice chorus cinema circle circus city clap clean clear
clever cliff climb clock close closet cloud clover club clue coach coast cocoa coffee coin collect comb comet comfort
compass concert cook cookie cool copper copy coral corn corner cosmic cottage cotton couch count cousin cover crawl
crayon create creek cricket crisp cross crown cruise crystal cube culture cup curry curtain cushion cycle daily dainty
daisy dance dancer dawn day decade decide deep denim design desk detail diamond dice dig dinner dish dive dock doctor
dolphin door dot double dough dove dozen dragon draw drawer dream drift drink drive driver drop drum duck dune dusk
eager eagle early earth easy echo edit eleven emerald energy engine enjoy epic eraser evening event example explore
fabric factory falcon famous fan fancy farm farmer fashion fast feast feather fence fern ferry fiddle field fig film
finch finish first fish fix flag flame flash flight flip float floor floral flower flute fly foam focus fold follow
forest fork form fortune fox frame fresh friend frog frost frozen fruit fudge funnel funny future galaxy gallery game
garage garden garlic gate gather gentle gift ginger give glad glass glide global globe glory glove glow gold golden
good goose grain grand grape grass gravy green greet group grove grow guard guava guess guest guide guitar habit
hammer hamster handy happen happy harmony harp hat hatch hawk hazel hello help hero heron hike hill hinge hint history
hobby hold holiday home honest honey hope horse host hotel house hum humble ice icon idea ideal igloo imagine indigo
inside inspire instant invent invite iron island ivy jacket jade jaguar jam jar jasmine jazz jelly jewel jog join joke
jolly journey joy joyful juggle juice jump jungle keep kettle key kind kingdom kit kitchen kite kitten kiwi koala
label ladder lagoon lake lamb lamp land lantern laptop lark laser laugh launch leaf learn leather lemon lend length
lentil lesson letter liberty library lift light lily lime line linen lion listen lively lobby local lock lodge logic
look loop lotus lounge loyal luck lucky lunar lunch magic magnet magpie make mango map maple marble march market marsh
mask match meadow mellow melody melon melt memory menu merry metal middle mighty mild milk mind mint minute mirror
mission misty mitten mix mocha modern moment month moon morning mosaic moss motion motor mouse move muffin mug museum
mustard mystery name napkin nation nature nearby neat nectar needle nest news nice nickel noble noodle noon north note
novel number nutmeg oak oasis ocean offer office olive onion open opera orange orbit orchard orchid order otter outfit
outside oval oven oxygen pack paddle page paint painter palace palm pancake panda papaya paper parade parcel park
parrot party pass pasta path patio pattern peach peacock peanut pearl pebble pecan pelican pen pencil penguin people
pepper perfect person petal phone photo piano pick pickle picnic picture pie pier pigeon pillar pillow pilot pin pine
pink pirate pixel plan planet plant plate play plaza please plenty plot plum pocket poem poet point polish polite pond
pony popcorn porch port poster potato pottery powder present prime print proud puffin pull pumpkin puppet pure purple
purse puzzle quest quick quiet quilt quiz rabbit race racket radar radio radish rain rainbow raisin rally ranch range
rapid rare raven reach ready recipe record reef regal relax repair reply rescue resort rest return reward ribbon rice
rich riddle ride ring ripe rise river robin robot rock rocket roof rooster rope rose rotate royal ruby rug ruler run
runway rural rustic saddle safe saffron sailing sailor salad salmon salt salute samosa sample sand sandal satin save
scale scarf scenic school science scoop score screen seal search season second seed send sesame seven shade shadow
share sharp shelf shell shelter shine shiny ship shirt shoe shop shore shovel show shuttle signal silent silk silver
simple sing singer sink sister sit skate sketch skill skip sky sleep sleepy sleeve slice slide slope smart smile snow
snowy snug sock sofa solar solid solve song sonic sound soup south space spark sparrow speak special speed spice spicy
spin spinach spiral splash sponge spoon sport spread spring sprint spruce square stable stack stage stamp stand star
starry start station statue stay steady steam step stir stone store story stove stream street string strong student
studio study style subway summer summit sunbeam sunny sunrise sunset super supper sure surf swan sweater sweet swift
swim swing switch syrup table tablet taco tailor take talk tap target taste tasty taxi teacher team teapot tell tempo
tennis tent test thank theme think thread throw thunder ticket tidy tiger tile timer title toast today toffee tomato
torch towel tower town toy track trade trail train tram travel tray treat tree trip triple tripod trolley trophy
tropic trot trout truck true trumpet trunk trust truth try tulip tune tunnel turn turnip turtle tutor twenty twist
uncle unicorn unique unlock upbeat update urban useful valley vanilla vase velvet venue verse vest video view villa
village violet violin vision visit vivid voice volcano voyage waffle wagon wake walk wall wallet walnut wander warm
wash watch water wave wax weave weekend welcome wheat wheel whisper whistle wild willow win wind window wing winter
wisdom wise wish witty wizard wonder wool word work world writer yard yarn year yellow young zebra zero zesty zigzag
zip zoo
`.trim().split(/\s+/);
