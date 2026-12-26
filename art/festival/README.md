# The festival, made in Blender

Everybody at the festival, every move they make and the stage they do it on. Made with Blender 5.3, from scratch: no downloaded models or motion capture, and nobody in it is a real person.

- `festival-people.blend`: the performer, two dancers, six people from the crowd, and every move they know. Open it and press play. Eighteen of the moves are signatures: each song on an album gets one no other song on it has (`apps/web/src/show/steps.ts` hands them out). Seven are ways to jump off the stage (`apps/web/src/festival/jumps.ts` says where each one lands).
- `festival-stage.blend`: the Ribcage, the stage.
- `festival-summit.blend`: the Summit, the mountain stage Astroworld songs get.

## Changing something

Change a move, a body or the rig in `festival-people.blend`, save it, then send it to the app:

```
blender -b --factory-startup -P build.py -- export
```

That writes `apps/web/src/festival/assets/people.pack`. Moves run at 12 frames to a beat with the kick on frame 0, 12, 24 and so on, and the last frame must match the first. The app plays them at the song's own speed.

## Building it all again from the code

This replaces both .blend files, so anything changed by hand in them is lost.

```
blender -b --factory-startup -P build.py -- person artist    # and dancer, dancer2, fan1 to fan6
blender -b --factory-startup -P build.py -- cast             # everyone and every move
blender -b --factory-startup -P build.py -- stage
blender -b --factory-startup -P build.py -- summit
```

`rig.py` is the skeleton, `moves.py` the moves, `people.py` the bodies and clothes, `stage.py` and `summit.py` the stages. `apps/web/src/festival/people.test.ts` checks the results: loops join up, feet don't slide, jumps land on the beat, the mic is at the mouth.
