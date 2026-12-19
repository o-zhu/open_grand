# From key press to impact

Open **Action**, select **C4** and set **Sound → Sustain depth** to 0%.
Leave **Soft** off. Press **Strike** in each mode, then drag through the
stroke. The hammer reaches the strings about 20 ms later in the second
example, at almost the same speed.

| Input from rest | Time to first contact | Hammer speed at contact |
| --- | ---: | ---: |
| Touch, velocity 64 | 44.38 ms | 2.417 m/s |
| Force, 5 N with a 60 ms rise | 64.72 ms | 2.415 m/s |

In this simulation, **Force** sets the fingertip load on the key front.
**Impact** plots the force between the hammer felt and the wires.

## Follow the mechanism

As the key pivots, a brass capstan lifts a hinged lever called the wippen.
The jack pushes against the knuckle on the hammer shank, then slips clear
at let-off. The hammer flies the last 1.27 mm on its own. The backcheck
can catch the returning hammer while the key stays down. On release, the
repetition lever lifts the hammer so the jack can reset.

[The linkage](../src/action/linkage.mjs) relates 10.16 mm of key dip to
47.625 mm of hammer travel. It solves the contact geometry at 385 positions
up to let-off. The cutaway uses a straight key. The [full keyboard](../src/instrument/register.mjs)
fits the balance point of each key to its reach and strike position.

## Touch and score timing

[Touch](../src/action/action.mjs) maps velocity 1–127 to a launch speed
of 0.39–6.34 m/s. It blends the pressed and struck timing curves from
[Goebl, Bresin and Galembo, figure 6](https://www.ofai.at/~werner.goebl/papers/Goebl-Bresin-Galembo_JASA2005_PianoAction.pdf)
between 0.9 and 4.2 m/s. The blend and velocity mapping are modeling choices.
Gravity slows the hammer during free flight. Touch zero gives a silent
stroke that still lifts the damper on a damped note.

The [score planner](../src/audio/sequence.mjs) treats each onset as the
instant of impact and works backward to the start of the stroke. The
softer notes of a chord can start moving first. A [live MIDI Note On](../src/app.mjs)
starts at impact. Clicking a virtual key starts at the top of its travel.

Key return takes 74 ms. A repeat can begin as early as 28.86 ms after
release if the hammer has settled onto its support. The planner shortens
the driven stroke to match the remaining travel. It merges same-key
onsets less than 14 ms apart and flags other impossible repeats while
preserving their sounding events.

## Force and damper load

[The force experiment](../src/action/force.mjs) starts from rest and
integrates the downward motion of the key. Its fourth-order Runge–Kutta
solver uses steps of up to 0.125 ms by default, shortening them at each
change in contact. The effective mass at the finger changes with lever
position, damper pickup and hammer release.
Inertia and friction estimates draw on [Hirschkorn’s action measurements](https://uwspace.uwaterloo.ca/items/18deda35-0851-4ac5-86ba-5bbde8d25315)
on another instrument. The force ramp, damper masses and return motion
are assumptions. The commanded force can peak after the jack has let go.

On C4 with a 60 ms rise, try **0.50 N** to stall the key, **0.55 N** to
let the hammer escape and fall 1.04 mm short, then **0.60 N** to strike.
Return to 0.55 N and change sustain depth from 60% to 65%. The miss
becomes a quiet strike. The [pedal linkage](../src/action/pedals.mjs)
has already raised the damper, leaving less work for the key.

## Check a change

The [Impact inspector](../src/impact.mjs) uses an [isolated 48 kHz solve](../src/audio/analysis.mjs)
with the strings initially at rest. Contact duration and rebound speed
feed back into the animation. In the [mechanical study](acoustics.md),
the hammer can strike wires already in motion. In the main piano,
[Lune Physical](engines.md) starts a new strike and damps the previous
one on that key.

At 5 N on C4, engage **Soft** and inspect **Wire 1 force**. The
[Traditional stop](../src/action/shift.mjs) shifts the action 2.55 mm
and clears the bass-side wire. The 1 mm Concert stop keeps all three
wires under the hammer.

After `npm ci`, run the focused checks from the repository root.

```sh
node tests/action.mjs
node tests/action-contact.mjs
node tests/force.mjs
node tests/force-pedal.mjs
```

These cover linkage clearances, repetition, contact timing, energy
balance and sensitivity to a fourfold reduction in integration step.
For changes to moving parts, also [rebuild and check the assembly](instrument.md).
