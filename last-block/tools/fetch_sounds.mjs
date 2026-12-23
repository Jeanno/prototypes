// Downloads CC0 recordings from archive.org, cuts out the clips the game uses, and writes <out dir>/*.mp3, index.json and SOURCES.md.
// Usage: node tools/fetch_sounds.mjs <cache dir> <out dir> [clip name…]     Needs ffmpeg with libmp3lame. The originals take about 700 MB.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process';
const [cache, out, ...only] = process.argv.slice(2), RATE = 44100, CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
// clip | seconds | archive.org item / file (without its _CS_USC.wav or .wav ending) | start times, start+seconds to override | options
//   hp: high-pass Hz (40)   fade: share of the clip that fades out (0.5)   loop: steady sound, cut exactly, no fades, no noise reduction   at: cut exactly, short fades
//   in: seconds of fade-in (0.001, 0.02 with at)   raw: no noise reduction   q: mp3 quality (4)   th: the clip starts where it first reaches this share of its peak (0.3)
const LIST = `
pistol    0.75 SSE_Library_GUNS/PISTOL/GUNPis_Exterior pistol shots | 0.02 3.37 7.3 11.36 | raw
revolver  1.0  SSE_Library_GUNS/PISTOL/GUNPis_big revolver shots | 0.2 4.13 8.1 | raw
smg       0.36 SSE_Library_GUNS/PISTOL/GUNPis_Derringer 22 pistol shots | 0.13 3.39 | raw
body      0.4  Red_Library_Guns_Misc/R30-21-Pistol or Rifle Single Shots | 0.42 2.54 | raw
shotgun   1.1  SSE_Library_GUNS/SHOTGUN/GUNShotg_Shotgun | 0.01 | raw
blast     0.9  Red_Library_Guns_Misc/R11-48-Shotgun Blast | 0.23 | raw
sawnoff   1.1  SSE_Library_GUNS/SHOTGUN/GUNShotg_Gun Shot; very big | 0.03 | raw
bigshot   1.1  Red_Library_Guns_Misc/R11-57-Shotgun Blast | 0.24 | raw
m4        0.42 SSE_Library_GUNS/RIFLE/GUNRif_Very sharp small rifle fire | 0.02 2.07 | raw
ak        0.6  SSE_Library_GUNS/RIFLE/GUNRif_30 30 rifle shots | 0.11 3.18 6.33 | raw
hunting   1.3  SSE_Library_GUNS/RIFLE/GUNRif_Rifle shots with good reverb | 0.14 4.31 8.7 | raw
tail      2.6  SSE_Library_GUNS/RIFLE/GUNRif_Distant rifle shot with long reverb | 0.14 | hp=60 raw
rack      0.5  SSE_Library_GUNS/MECHANISM/GUNMech_Slide breech pistol; indoors | 5.25 7.16 | hp=150
magout    0.2  SSE_Library_GUNS/MECHANISM/GUNMech_Loading a clip into a rifle | 1.38 | hp=150
magin     0.42 SSE_Library_GUNS/MECHANISM/GUNMech_Loading a clip into a rifle | 4.58 5.66 | hp=100
shellin   0.16 SSE_Library_GUNS/MECHANISM/GUNMech_Loading shotgun; indoors | 1.97 4.64 9.89 14.75 | hp=120
pump      0.55 Red_Library_Guns_Misc/R12-24-Rifle Cocking, Close | 1.89 | hp=100
pump      0.75 Red_Library_Guns_Misc/R12-26-Guns Cocking | 0.39 | hp=100
bolt      0.78 SSE_Library_GUNS/MECHANISM/GUNMech_Cocking bolt action rifle; indoors | 0.19 2.35+1.1 | hp=100
cylinder  0.26 SSE_Library_GUNS/MECHANISM/GUNMech_Pistol revolvers spins and fires without | 1.45 3.08 7.96 | hp=150
dry       0.13 SSE_Library_GUNS/MECHANISM/GUNMech_Cock and fire empty rifle; many takes | 1.54 2.58 5.1 | hp=150
casing    0.3  SSE_Library_BULLETS/SHELL/BLLTShel_Ejecting shells from 357 magnum pistol | 4.08 6.29 9.29 10.48 13.11 | hp=600
cartridge 0.16 SSE_Library_BULLETS/SHELL/BLLTShel_Loading cartridges into a rifle | 1.92 4.16 6.51 8.97 | hp=200
bow       0.42 SSE_Library_WEAPONS/ARROW/WEAPArro_Shooting arrows from bow; indoors | 0.43 22.98 29.7
arrow     0.35 SSE_Library_WEAPONS/ARROW/WEAPArro_Hard arrow thuds into soft wood | 0.02 0.56
creak     0.5  Red_Library_Foley_Props_2/R22-34-Light Wood Creaks | 8.47 15.19 17.19 18.13 | hp=120
swing     0.3  SSE_Library_WEAPONS/WHIP/WEAPWhip_Whip whoosh | 3.26 5.48 7.63 9.8 11.77 | hp=60 th=.1
swish     0.3  SSE_Library_WEAPONS/WHIP/WEAPWhip_Whip swishes; several | 6.76 8.32 11.32 13.74 16.16 | hp=80 th=.1
punch     0.2  Red_Library_Fights/R15-03-Boxing Punches | 1.11
punch     0.26 Red_Library_Fights/R15-14-Soft Punches | 0.12 1.6
punch     0.35 Red_Library_Fights/R19-27-Big Fight Punches | 0.79 3.12 7.99
punch     0.2  Red_Library_Fights/R17-49-Rhythmic Punches | 0.256 1.196 1.664 3.48
skull     0.18 SSE_Library_FIGHT/IMPACT/FGHTImpt-PIPE_Thumps on the head with steel pipe | 0.51 2.15 3.51 4.89
bone      0.2  Red_Library_Foley_Props_4/R27-09-Sticks or Bones Break | 2.15 4.98 | hp=120
bone      0.2  Red_Library_Foley_Props_4/R27-08-Snap and Break Large Stick or Limb | 3.29 9.79 13.14 | hp=120
chop      0.18 SSE_Library_WOOD/IMPACT/WOODImpt_Cutting or chopping with large knife or machete | 0.49 4.52 12.33 15.54
stab      0.28 Red_Library_Weapons_Swords/R26-30-Sword Stabs or Scrapes | 7.63 9.73 14.34 16.59 | hp=80
gore      0.35 GOLD_TAPE_57_Space_Flight_Chatter/G57-05-Creature Getting Stabbed | 6.62 8.69 10.79 11.88 13.34 15.97 20.30 | hp=120
fall      0.5  SSE_Library_FIGHT/BODYFALL/FGHTBf_Two body falls on wood | 0.92 4.31 | th=.12
fall      0.5  GOLD_TAPE_24_Body_Falls/G24-02-Body Fall on Dirt | 4.73 8.46 | th=.12
fall      0.7  GOLD_TAPE_24_Body_Falls/G24-06-Body Fall on Wooden Floor | 2.0 | th=.12
fall      0.55 GOLD_TAPE_24_Body_Falls/G24-11-Single Body Fall on Wood | 2.64 | th=.12
fall      0.32 Red_Library_Fights/R15-19-Muffled Body Fall | 6.16 | th=.12
clang     0.5  SSE_Library_METAL/IMPACT/METLImpt_Metal hits against metal; foley | 0.57 5.14 8.07 10.41 15.31 | hp=100
tink      0.4  SSE_Library_METAL/IMPACT/METLImpt_Misc metal hitting metal; good tone; bad | 0.84 2.24 4.25 7.03 | hp=200
drum      0.6  SSE_Library_METAL/IMPACT/METLImpt_Metal barrel being hit with wooden hammer; | 0.15 1.42 2.69 4.14
debris    1.6  SSE_Library_METAL/IMPACT/METLImpt_Metal objects hitting and fall | 0.68 3.22 | hp=120
door      0.42 SSE_Library_WOOD/IMPACT/WOODImpt_Battering ram bangs against heavy door | 0.7 2.23 3.79 5.36 6.9
plank     0.32 Red_Library_Impacts/R27-18-Axe Hits Wood Door | 1.26 11.62 19.81
wood      0.3  SSE_Library_WOOD/IMPACT/WOODImpt_Wooden barrel drop; several | 1.37 7.01 18.59 30.98
splinter  0.4  Red_Library_Foley_Props_4/R26-23-Smashing Wood on Wall | 2.55 6.12+0.6 8.16
groan     1.9  Red_Library_Voices_Mixed/R15-58-Zombies Moaning | 0.7 2.7+2.3 5.0+2.3 8.0+1.5 9.8+1.2 | hp=70 at
groan     2.3  Red_Library_Voices_Men_1/R15-56-Man Groaning in Sleep | 5.2 8.7 11.57 | hp=70 at
groan     1.1  Red_Library_Voices_Men_1/R21-08-Man Moans | 0.43+0.85 2.85 9.59+0.9 | hp=70 at
growl     1.2  SSE_Library_CREATURES/MONSTER/CREAMnstr_Monster Growls and roars; slowed animal growl | 9.53 11.22+2.2 15.87+1.9 30.44+1.75 34.84+1.9 44.13 | hp=60 at
attack    0.8  SSE_Library_CREATURES/MONSTER/CREAMnstr_Monster Growls and roars; slowed animal growl | 5.0+0.9 6.47+0.64 7.68+0.4 8.55+0.42 13.97 32.77 38.55 | hp=70 at
attack    1.2  SSE_Library_CREATURES/HUMANOID/CREAHmn-WEREWOLF_Werewolf; heavy breathing and growling | 6.32 22.54 | hp=70 at
attack    0.35 Red_Library_Voices_Men_1/R15-31-Man Growling and Grunting | 0.26 2.37 4.5+0.38 6.25 7.95+0.75 | hp=70 at
die       1.25 SSE_Library_VOICES/MALE/VOXMale_Wheezing of dying man who?s been shot | 0.32 3.78 6.93+1.75 11.54+0.98 13.8+1.1 | hp=70 at
die       1.2  Red_Library_Voices_Men_1/R15-46-Man Choking | 6.74 10.04 | hp=70 at
brute     2.8  SSE_Library_CREATURES/MONSTER/CREAMnstr_Deep throated growls of a big cat slowed | 0.03 11.4+2.4 21.8 32.9 | at
scream    1.87 SSE_Library_CREATURES/MONSTER/CREAMnstr_Half grown monster screaming | 0.03 2.3+3 6.96+2.2 | hp=90 at
horde     7.3  Red_Library_Crowds_Indoor_2/R08-46-Zombie Group | 1.0 | hp=110 loop q=6
hurt      0.45 SSE_Library_VOICES/EFFORTS/VOXEfrt_Man Grunts | 1.54+0.3 6.09+0.22 14.07 | hp=80
hurt      0.3  Red_Library_Voices_Men_2/R19-16-Male Grunts | 0.36 4.48 7.98+0.32 | hp=80
step_hard 0.2  Red_Library_Footsteps_4/R27-45-Footsteps on Hard Surface | 0.70 1.53 2.30 3.01 3.71 4.35 5.56 7.27
step_wood 0.24 Red_Library_Footsteps_1/R10-21-Walking with Boots on Wooden Floor | 0.93 1.89 2.70 3.46 5.11 6.10 6.98 | hp=90
step_tile 0.2  Red_Library_Footsteps_1/R10-22-Shoes on Tile Floor | 20.588 26.716 32.104 32.928 36.360 37.272 40.164 52.008
step_dirt 0.24 Red_Library_Footsteps_3/R11-22-Uneven Footsteps on Dirt | 2.57 5.38 6.13 9.07
step_dirt 0.2  Red_Library_Footsteps_3/R11-11-Running on Dirt | 0.65 1.50 6.14 8.06 9.17 9.77
step_wet  0.3  Red_Library_Footsteps_2/R10-31-Walking in Water | 1.92 3.68 4.21 7.92 8.42+0.5 9.91 11.36 12.06 | hp=150
step_big  0.3  Red_Library_Footsteps_2/R10-49-Heavy Steady Steps | 0.53 1.12 1.71 2.30 2.87 3.49
car_idle  4.6  Red_Library_Cars_3/R16-59-Steady Idling Motor | 0.25 | loop q=5
car_run   6    Red_Library_Cars_3/R20-37-Constant Fast Car Engine | 3 | loop q=5
bike_idle 5    SSE_Library_VEHICLES/ATV/VEHAtv_go cart or lawnmower idling | 2 | loop q=5
bike_run  6    Red_Library_Motorcycles/R16-51-Large Motorcycle Running | 1.5 | loop q=5
skid      2.6  SSE_Library_VEHICLES/SKID/VEHSkid_Dull car skids; might work as sweeteners | 3.35 | loop hp=150
starter   0.8  SSE_Library_VEHICLES/CAR/VEHCar_Car engine tries to start with week battery; | 2.88 5.19 7.75 | hp=80 th=.12
startup   2.4  GOLD_TAPE_13_13.1_Cars/G13-03-Medium Car Start and Out 5x | 17.62 31.32 45.06 | at
crash     2.2  SSE_Library_VEHICLES/CAR/VEHCar-CRASH_Heavy automobile crash | 0.34
crash     1.4  SSE_Library_VEHICLES/CAR/VEHCar-CRASH_Heavy short car crash | 0.32
crash     1.0  SSE_Library_METAL/CRASH & DEBRIS/METLCrsh_Two cars crash foley; good metallic bump | 0.57
crunch    0.6  SSE_Library_METAL/IMPACT/METLImpt_Metal foley for car crash; much crunching | 0.14 3.38+0.9 4.54+0.9 8.96+0.4 9.79+0.4
cardoor   0.6  SSE_Library_VEHICLES/DOOR/VEHDoor_Car door movement | 2.33 8.32
cardoor   0.4  GOLD_TAPE_31_Doors/G31-14-Car Door | 3.29 11.56
horn      0.65 Red_Library_Bells_Horns_Whistles/R12-50-Old Car Horn Beeps | 0.45 3.57 | hp=150 fade=0.2
glass     0.5  SSE_Library_GLASS/BREAK/GLASBrk_Small & medium glass breaking; many takes | 0.36+1.0 3.26+0.8 6.40+0.9 8.94+0.6 11.24+0.9 17.40+0.7 19.76+1.0 23.14+0.8 32.45+0.7 34.64+0.6 | hp=200
glass     0.7  SSE_Library_GLASS/CRASH & DEBRIS/GLASCrsh_Small glass breaks | 0.12+1.1 1.50+0.9 3.66+1.1 | hp=200
ignite    0.7  SSE_Library_FIRE/WHOOSH/FIREWhsh_Flare whoosh | 0.25 | th=.12
ignite    2.0  SSE_Library_FIRE/GAS/FIREGas_Igniting gas jets; trike and gas flame | 2.29 | th=.12
burn      8    Red_Library_Fire/R09-66-Close Up Burning Fire | 3 | loop q=5
match     0.6  Red_Library_Foley_Props_1/R16-13-Match Being Struck and Lit | 0.64 2.03 3.91 | hp=200 at fade=0.4
boom      2.2  SSE_Library_EXPLOSIONS/REAL/EXPLReal_Grenade explodes | 0.05 | raw
boom      1.6  SSE_Library_EXPLOSIONS/REAL/EXPLReal_Hand grenade; 3 explosions | 1.6 | raw
bigboom   3.5  SSE_Library_EXPLOSIONS/REAL/EXPLReal_Heavy explosion with reverberation | 0.31 | raw
bigboom   3.6  SSE_Library_EXPLOSIONS/REAL/EXPLReal_Large explosion with debris | 0.05 | raw
rain      13   Red_Library_Nature_Rain/R30-25a-Steady Heavy Rain | 5 | loop q=5 hp=120
rain_in   11   SSE_Library_RAIN/INTERIOR/RAINInt_Rain on a flat roof | 3.5 | loop q=6
wind      15   Red_Library_Nature_Wind/R22-15-Noisy Dull Wind | 5 | loop q=6
city      16   Red_Library_Ambience_2/R10-02-Urban Ambient Noise Whoosh and Hum | 5.5 | loop q=6
thunder   9    SSE_Library_WEATHER/THUNDER/THUN_Thunder; long distant rolling sound | 4.06 | q=6 at raw
thunder   6.5  Red_Library_Nature_Rain/R30-28-Classic Thunder Clap | 0.56 | q=6 at
dog       0.3  SSE_Library_ANIMALS/DOG/ANMLDog_Distant dogs barking; growling; whimpering | 1.88 4.84 7.96 20.72 | hp=200
siren     11   SSE_Library_ALARMS/SIREN/ALRMSirn_Air raid siren | 2 | q=5 at raw
heli      8    GOLD_TAPE_36_Helicopters/G36-19-Helicopter Constant Hover | 5 | loop q=5
flare     1.6  SSE_Library_GUNS/MISC/GUNMisc-FLARE_Flare gun fires | 0.09
birds     6    Red_Library_Animals_Birds/R01-24-Birds Chirping Outside | 1.7 | hp=1200 at
heart     0.6  SSE_Library_HUMAN/HEARTBEAT/HMNHart_Human heartbeat | 1.44 2.10 | hp=25 at
zip       0.4  Red_Library_Machines_2/R23-47-Zipper being Zipped | 0.32+0.36 1.98+0.46 | hp=200 at
chew      0.22 Red_Library_Voices_Mixed/R15-28-Chewing Sounds | 0.14 1.84 3.18 3.76 4.37 4.97 5.62 | hp=100
can       0.35 SSE_Library_FOOD_DRINK/DRINKING/FOODDrnk_Opening a can of beer or soda with opener; | 5.70 12.35 19.05 | hp=200
pour      1.4  Red_Library_Foley_Props_5/R30-23-Pour Liquid from Bottle to Glass | 2.0+0.75 | hp=150 th=.1
cork      0.2  Red_Library_Foley_Props_5/R30-41-Pull Corks Out of Bottle | 1.88 3.52 | hp=80
rip       0.3  Red_Library_Foley_Props_4/R20-12-Paper Rips | 7.54+0.36 9.86+0.22 10.16+0.26 | hp=250 th=.12 fade=0.3
cloth     0.4  Red_Library_Foley_Props_2/R18-05-Put On and Take Off Coat | 14.4 23.02+0.3 | hp=150 at in=0.05 fade=0.4
cloth     0.5  Red_Library_Foley_Props_2/R21-42-Heavy Fabric Rustling | 10.54+0.6 11.24 12.49+0.42 13.28+0.7 14.78+0.42 | hp=150 at in=0.05 fade=0.4
bag       0.3  Red_Library_Foley_Props_1/R17-26-Canvas Bag | 0.26 1.07 2.3 13.36 14.47 32.94 | hp=120 th=.12
leather   0.2  Red_Library_Foley_Props_1/R12-62-Bridle and Leather Foley | 7.91 8.38 14.49 | hp=150
latch     0.6  SSE_Library_DOORS/HARDWARE/DOORHdwr_Short door latch | 0.01 | hp=120
search    0.5  Red_Library_Foley_Props_1/R17-20-Rifling Through a Desk | 1.22 2.3+0.9 5.59 6.97 7.92 | hp=120 th=.12
search    0.55 Red_Library_Foley_Props_1/R16-38-Drawers Open Shut | 0.48 2.86 | hp=100 th=.12
spray     2.4  SSE_Library_AIR/BURST/AIRBrst_Carbon dioxide fire extinguisher; long blast | 1.5 | loop hp=200
door_open 0.45 SSE_Library_DOORS/WOOD/DOORWood_Light wooden door open & close | 0.28 | hp=100 th=.12
door_open 0.42 SSE_Library_DOORS/WOOD/DOORWood_Wooden door opens and closes | 0.56 | hp=100 th=.2
door_open 0.36 Red_Library_Doors/R09-23-Door Open and Shut with Knob | 1.155 | hp=100
door_open 0.4  Red_Library_Doors/R09-30-Lightweight Door | 2.32 | hp=100 th=.2
door_open 0.55 GOLD_TAPE_31_Doors/G31-10-Light to Medium Weight Wooden Door | 1.7 17.66 | hp=100
door_shut 0.5  SSE_Library_DOORS/WOOD/DOORWood_Light wooden door open & close | 2.78 | hp=80 th=.12
door_shut 0.45 SSE_Library_DOORS/WOOD/DOORWood_Wooden door opens and closes | 3.67 | hp=60
door_shut 0.5  SSE_Library_DOORS/WOOD/DOORWood_Wooden door opens and closes with extra movement | 6.99 | hp=80 th=.12
door_shut 0.45 Red_Library_Doors/R09-23-Door Open and Shut with Knob | 1.695 13.605 | hp=80
door_shut 0.5  GOLD_TAPE_31_Doors/G31-10-Light to Medium Weight Wooden Door | 6.965 15.36 | hp=80
door_slam 0.75 GOLD_TAPE_31_Doors/G31-05-Wooden Door Slam | 3.09 | hp=60 th=.12
door_slam 0.6  GOLD_TAPE_31_Doors/G31-02-Wooden Door Open and Slam | 2.41 12.31 17.09 | hp=60 th=.12
door_slam 0.75 Red_Library_Doors/R17-10-Door Slam and Rustle | 2.84 | hp=60 th=.12
door_slam 0.6  Red_Library_Doors/R09-02-Two Slams | 2.38 | hp=50 th=.12
door_lock 0.5  Red_Library_Doors/R09-42-Unlocking a Door with Key Jingle | 13.055 22.62+0.35 23.805 32.4+0.6 | hp=150
door_lock 0.45 Red_Library_Doors/R09-41-Opening Shutting and Locking Door | 5.965+0.6 | hp=120
door_lock 0.4  Red_Library_Doors/R30-22-Wood Door Hardware Variety | 12.72 14.57 | hp=100
door_lock 0.5  SSE_Library_MECHANICAL/LOCK/MECHLock_Lock opens; could be door; gun or other small | 2.455+0.75 7.335 | hp=150
door_try  0.55 GOLD_TAPE_31_Doors/G31-39-Locked Door | 5.835 7.25+0.45 9.365 10.115 11.385 14.63 16.315 | hp=120
door_bang 0.5  Red_Library_Impacts/R28-55-Thumps on Large Hollow Wooden Surface | 0.524 2.696 3.416 9.208 12.12 14.916 | hp=45 th=.15
door_bang 0.4  Red_Library_Doors/R09-12-Wooden Thuds and Slams | 3.544 12.588 16.2 18.424 | hp=60 th=.15
door_bang 0.35 Red_Library_Doors/R09-14-Wooden Bangs | 0.676 | hp=50 th=.15
door_creak 0.42 Red_Library_Foley_Props_3/R22-45-Big Wood Creaks | 15.03 16.89+0.5 19.29 24.24 28.68 32.27 | hp=120 th=.15
door_break 1.5 Red_Library_Doors/R09-40-Breaking a Wooden Door | 0.565 | hp=60
door_break 0.8 Red_Library_Foley_Props_2/R22-32-Chop and Smash Wood Objects | 4.955 7.0 16.22 | hp=60 th=.15
crack     0.5  GOLD_TAPE_26_Crashes/G26-12a-Wood Splinters | 2.86+0.6 4.74 8.44 10.15 | hp=100 th=.15
pry       0.95 GOLD_TAPE_26_Crashes/G26-26-Crowbar Prying Squeaky Wood | 15.6+0.85 28.92 38.94+0.68 41.65 | hp=180 th=.12 fade=0.25
nail      0.45 GOLD_TAPE_26_Crashes/G26-26-Crowbar Prying Squeaky Wood | 15.6 18.35 31.14+0.35 42.12+0.35 | hp=180 th=.12 fade=0.3
gate_open 0.5  GOLD_TAPE_31_Doors/G31-42-Metal Door with Slam | 6.6 | hp=100 th=.15
gate_open 0.45 GOLD_TAPE_31_Doors/G31-17-Rickety Metal Door | 2.05 | hp=100 th=.15
gate_open 0.5  GOLD_TAPE_31_Doors/G31-09-Light Metal Door | 7.1 | hp=100
gate_shut 0.6  GOLD_TAPE_31_Doors/G31-42-Metal Door with Slam | 23.39 | hp=80 th=.15
gate_shut 0.45 GOLD_TAPE_31_Doors/G31-17-Rickety Metal Door | 5.9 7.54 | hp=80 th=.15
gate_shut 0.45 GOLD_TAPE_31_Doors/G31-09-Light Metal Door | 4.6 7.72 | hp=80
gate_slam 0.8  SSE_Library_DOORS/PRISON/DOORPrisn_Jail door squeak; could be other large door | 6.545 11.41 17.35 | hp=50 th=.15
gate_slam 0.65 Red_Library_Doors/R09-01-Metal Door Slam | 1.02 | hp=50 th=.12
gate_rattle 0.8 SSE_Library_DOORS/PRISON/DOORPrisn_Shaking prison cell door; or other metal | 1.95 2.72 8.06+0.75 10.1+1 | hp=100 th=.15 fade=0.3
gate_bang 0.5  Red_Library_Metal/R09-22-Metal Banging and Clanging | 6.28 7.2 15.43 20.93+0.65 | hp=70
gate_bang 0.65 GOLD_TAPE_31_Doors/G31-15-Small Metal Door | 5.515 | hp=60 th=.15
pane_open 0.5  GOLD_TAPE_31_Doors/G31-29-Glass Pane Door with Footsteps | 5.93 6.8 29.27 | hp=100 th=.15
pane_shut 0.55 GOLD_TAPE_31_Doors/G31-29-Glass Pane Door with Footsteps | 10.22 14.29 32.36 | hp=80 th=.15
shutter_roll 1.05 GOLD_TAPE_31_Doors/G31-45-Very Heavy Metal Sliding Door | 6.24 8.95 | hp=90 at in=0.04 fade=0.2
shutter   0.9  GOLD_TAPE_31_Doors/G31-01-Metal Rattling Door | 7.46 17.68 18.46 24.43 | hp=100 th=.15 fade=0.3
shutter   0.95 GOLD_TAPE_31_Doors/G31-43-Clattering Door | 4.56 | hp=100 th=.15 fade=0.2
shutter_bang 0.6 GOLD_TAPE_31_Doors/G31-01-Metal Rattling Door | 11.61 14.39 26.28 27.03 | hp=80 th=.15
shutter_bang 0.4 GOLD_TAPE_31_Doors/G31-43-Clattering Door | 3.52 9.195 | hp=80
`;
const clips = [], seen = {};
for (const l of LIST.trim().split('\n')) {
  const [head, starts, opt = ''] = l.split(' | '), [, name, sec, item, file] = head.match(/^(\S+)\s+([\d.]+)\s+([^/]+)\/(.+)$/), o = Object.fromEntries(opt.split(' ').filter(Boolean).map(s => { const i = s.indexOf('='); return i < 0 ? [s, true] : [s.slice(0, i), s.slice(i + 1)]; }));
  for (const s of starts.trim().split(/\s+/)) { const [at, len = sec] = s.split('+'); seen[name] ??= 0; clips.push({ name, id: name + seen[name]++, item, file: file.trim(), at: +at, len: +len, o }); }
}
const get = async u => { for (let i = 0; ; i++) try { const r = await fetch(u, { headers: { 'user-agent': 'game-asset-fetch/1.0' } }); if (!r.ok) throw Error(r.status + ' ' + u); return Buffer.from(await r.arrayBuffer()); } catch (e) { if (i > 3) throw e; await new Promise(r => setTimeout(r, 1000 * 2 ** i)); } };
const bare = n => n.replace(/(_CHS|_CS)?(_USC)?\.wav$/i, ''), items = {}, files = {};
const item = n => items[n] ??= get('https://archive.org/metadata/' + n).then(b => { const d = JSON.parse(b); if (!/creativecommons\.org\/publicdomain\/zero\//.test(d.metadata?.licenseurl)) throw Error(n + ': not marked CC0'); return d; });
// Each original goes into its own folder; noise is its quiet level in dBFS, for the noise reduction (measured the same way whichever clips are asked for).
const source = c => files[c.item + '/' + c.file] ??= (async () => {
  const d = await item(c.item), hits = d.files.filter(f => /\.wav$/i.test(f.name) && bare(f.name) === c.file); if (hits.length !== 1) throw Error(hits.length + ' files match');
  const dir = path.join(cache, bare(path.basename(hits[0].name)).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')), wav = path.join(dir, 'a.wav'), md5 = b => crypto.createHash('md5').update(b).digest('hex');
  if (!fs.existsSync(wav) || md5(fs.readFileSync(wav)) !== hits[0].md5) { const b = await get('https://archive.org/download/' + encodeURI(c.item + '/' + hits[0].name).replace(/[?#]/g, encodeURIComponent)); if (md5(b) !== hits[0].md5) throw Error('checksum'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(wav, b); }
  const e = rms(decode(wav, 0, 600, clips.find(k => k.item === c.item && k.file === c.file).o.hp || 40), 0.05).sort((a, b) => a - b); return { wav, name: hits[0].name, noise: 20 * Math.log10(e[e.length * 0.1 | 0] + 1e-6) };
})();
// Audio goes through files, not pipes: on macOS a large pipe to ffmpeg can leave both sides waiting for each other.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-')); process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true })); let nth = 0;
const run = args => execFileSync('ffmpeg', ['-v', 'error', '-y', '-nostdin', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
const decode = (wav, ss, t, hp, af = '') => { const f = path.join(tmp, nth++ + '.raw'); run(['-ss', String(Math.max(0, ss)), '-t', String(t), '-i', wav, '-ac', '1', '-ar', String(RATE), '-af', `highpass=f=${hp}${af}`, '-f', 'f32le', f]); const b = fs.readFileSync(f); fs.rmSync(f); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3))); };
const rms = (x, w) => { const n = w * RATE | 0, r = []; for (let i = 0; i + n <= x.length || !i; i += n) { let s = 0; for (let j = i; j < Math.min(x.length, i + n); j++) s += x[j] * x[j]; r.push(Math.sqrt(s / n)); } return r; };
function cut(c, f) {
  const lead = Math.min(c.at, 0.35), { o } = c, nr = o.raw || o.loop || f.noise < -75 ? '' : `,afftdn=nr=12:nf=${Math.max(-80, Math.min(-20, f.noise + 2)).toFixed(0)}`;
  const x = decode(f.wav, c.at - lead, lead + c.len + 0.35, o.hp || 40, nr); let a = lead * RATE | 0;
  if (!o.loop && !o.at) { const w = 0.001, from = Math.max(0, lead - 0.05), e = rms(x.subarray(from * RATE | 0), w), pk = Math.max(...e.slice(0, (c.len + 0.05) / w | 0)); let i = e.findIndex(v => v > pk * (o.th || 0.3)); if (i * w > 0.2) i = 50; a = Math.max(0, (from + i * w - 0.002) * RATE | 0); }
  const y = x.slice(a, a + (c.len * RATE | 0)), n = y.length, fi = o.loop ? 0 : (o.in || (o.at ? 0.02 : 0.001)) * RATE, fo = o.loop ? 0 : n * (o.fade || (o.at ? 0.2 : 0.5));
  for (let i = 0; i < n; i++) y[i] *= Math.min(1, i / fi || 0) ** (fi ? 1 : 0) * (i > n - fo ? Math.cos((i - n + fo) / fo * Math.PI / 2) ** 2 : 1);
  const e = rms(y, 0.05), lv = o.loop ? Math.sqrt(e.reduce((s, v) => s + v * v, 0) / e.length) : Math.max(...e), pk = y.reduce((m, v) => Math.max(m, Math.abs(v)), 0), g = Math.min(10 ** ((o.loop ? -20 : -14) / 20) / lv, 0.89 / pk);
  for (let i = 0; i < n; i++) y[i] *= g; const raw = path.join(tmp, nth++ + '.raw'); fs.writeFileSync(raw, Buffer.from(y.buffer, y.byteOffset, y.byteLength)); run(['-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', raw, '-c:a', 'libmp3lame', '-q:a', String(o.q || 4), '-map_metadata', '-1', path.join(out, c.id + '.mp3')]); fs.rmSync(raw); return [n / RATE, 20 * Math.log10(pk * g), 20 * Math.log10(lv * g), 20 * Math.log10(g)];
}
fs.mkdirSync(out, { recursive: true }); const q = clips.filter(c => !only.length || only.includes(c.name)); let failed = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const c = q.shift(); try { const f = await source(c), r = cut(c, f); c.src = f.name; console.log(c.id.padEnd(12), r.map(v => v.toFixed(2).padStart(7)).join(' '), 'noise', f.noise.toFixed(0)); } catch (e) { failed++; console.log('FAILED', c.id, c.item, c.file, e.message.slice(0, 200)); } } }));
if (!only.length && !failed) {
  const keep = new Set(clips.map(c => c.id + '.mp3')); for (const f of fs.readdirSync(out)) if (f.endsWith('.mp3') && !keep.has(f)) fs.rmSync(path.join(out, f));
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(seen) + '\n'); const rows = {}; for (const c of clips) (rows[c.item + '/' + c.src] ??= { c, ids: [] }).ids.push(c.id);
  fs.writeFileSync(path.join(out, 'SOURCES.md'), `# Sound sources\n\nEvery clip is cut from a recording in the USC Sound Effects Archive on archive.org\n(collection [usc-sound-effect-archive](https://archive.org/details/usc-sound-effect-archive)). Each archive.org item listed below names\n[CC0 1.0](${CC0}) as its licence; \`tools/fetch_sounds.mjs\` stops if one does not. Clips are trimmed, filtered, levelled and encoded as mono mp3 by that tool.\nAll other sound in the game is synthesised in \`src/audio.js\`.\n\n| Clips | Item | Original file | Licence |\n|---|---|---|---|\n${Object.values(rows).map(({ c, ids }) => `| ${ids.join(' ')} | [${c.item}](https://archive.org/details/${c.item}) | ${c.src.replace(/\|/g, '\\|')} | [CC0 1.0](${CC0}) |`).join('\n')}\n`);
}
const size = fs.readdirSync(out).reduce((s, f) => s + fs.statSync(path.join(out, f)).size, 0); console.log(clips.length, 'clips,', failed, 'failed,', (size / 1048576).toFixed(2), 'MB in', out); process.exitCode = failed ? 1 : 0;
