"""Local projection patch. Leave the shared Android sources intact."""
def patch(source):
    def swap(old,new):
        nonlocal source
        assert source.count(old)==1,old
        source=source.replace(old,new)
    swap('function faceSurfaceOffset(bx, by) {','''function faceSurfaceOffset(bx, by) {
      // Follow: never warp individual vertices of the eye, cheek or chin.
      if (pose.follow) return [bx,by];''')
    swap('''lx += sinX * (0.064 * zDepth);
      ly += sinY * (0.048 * zDepth) + breathShift * 0.35;''','''if (pose.follow) {
        // A rigid plane per feature group. Depth changes the plane's translation,
        // never its scale. The face silhouette and printed blush stay together.
        const plane = zDepth < 0 ? .034*zDepth :
          zDepth === .12 ? .069 :
          zDepth >= .18 && zDepth <= .23 ? .104 :
          .059 + .046*zDepth;
        lx += sinX * plane;
        ly += sinY * plane * .69 + breathShift * .35;
      } else {
        lx += sinX * (0.064 * zDepth);
        ly += sinY * (0.048 * zDepth) + breathShift * 0.35;
      }''')
    swap('transformHead(x, y, 0.22)','transformHead(x, y, pose.follow ? .35 : .22)')
    swap('if (cheekAmt > 0.01)', 'if (!pose.follow && cheekAmt > 0.01)')
    for name in ('eyeScaleX','browScaleX'):
        swap('const '+name+' = 1.0 - clamp(', 'const '+name+' = pose.follow ? 1.0 : 1.0 - clamp(')
    swap('''const gx = (pose.gazeX || 0) * 0.0102;
        const gy = (pose.gazeY || 0) * 0.0070;
        const pScale = pose.pupilScale || 1.0;''','''// One gaze vector for both eyes, limited to each socket's own ellipse.
        // Stencil clips the moving iris at the sclera, including during a blink.
        const dx=pose.gazeX||0, dy=pose.gazeY||0;
        const radius=Math.hypot(dx,dy);
        const gain=radius<.78 ? 1 : (.78+.22*Math.tanh((radius-.78)/.22))/radius;
        // The printed irises sit slightly inward (+8 / -6.5 source px).
        // Ease toward a common socket-relative gaze near the horizontal edges.
        // A single weighted offset leaves the original neutral pose untouched.
        const socketBias = .75 * (scX0 + scX1 - iris.bbox[0] - iris.bbox[2]);
        const align = .8 * smoothstep(0, .8, Math.abs(dx * gain));
        const gx = pose.follow ? dx * gain * scW * 1.5 * .109 + socketBias*align : dx * .0102;
        const gy = pose.follow ? dy * gain * eyeH * .081 : dy * .0070;
        const pScale = pose.follow ? 1 : pose.pupilScale || 1.0;''')
    return source
