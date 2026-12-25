# The festival, made in Blender

Everybody at the festival, every move they make and the stage they do it on. Made with Blender 5.3, from scratch: no downloaded models or motion capture, and nobody in it is a real person.

- `festival-people.blend`: the performer, two dancers, six people from the crowd, and 50 moves. Open it and press play.
- `festival-stage.blend`: the Ribcage, the stage.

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
```

`rig.py` is the skeleton, `moves.py` the moves, `people.py` the bodies and clothes, `stage.py` the stage. `apps/web/src/festival/people.test.ts` checks the results: loops join up, feet don't slide, jumps land on the beat, the mic is at the mouth.
