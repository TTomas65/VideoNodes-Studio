// The crest is an analytic surface. Grains and spray follow it from an
// absolute timeline time so playback, seeking and export agree.
export const surgeVertex = `
precision highp float;
attribute vec4 grain;
uniform vec4 clock; // seconds, height, curl, spray
uniform vec4 view; // yaw, tilt, roll, zoom
uniform vec4 frame; // aspect, y offset, point size, focus
uniform vec4 lighting; // light level, shadow depth, glints, streak
uniform vec2 pan;
uniform vec4 pointer; // viewport position, reach, strength
uniform vec3 light;
uniform vec3 dark;
uniform vec3 body;
uniform vec3 rim;
varying vec4 tint;
varying vec3 shape;

vec2 turn(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return vec2(c*p.x-s*p.y, s*p.x+c*p.y);
}

vec3 camera(vec3 p) {
  p.xz = turn(p.xz, view.x);
  p.yz = turn(p.yz, view.y);
  p.xy = turn(p.xy, view.z);
  return p;
}

void main() {
  float time = clock.x;
  float z = mix(-3.3, 2.65, grain.y);
  float x = mix(-4.3, 4.5, grain.x);
  float ridgeAngle = 1.3*z - .74*time;
  float offset = .94 - .32*z + .28*sin(ridgeAngle) + .11*cos(1.1*time + .52*z);
  float spray = step(.972, grain.w);
  float age = fract(grain.x + time*.62 + grain.z*.23);
  x += .047*sin(time*1.5 + 2.5*z + 17.0*grain.z);
  x = mix(x, offset + .40 - .51*grain.z, spray);
  float d = x - offset;
  float width = mix(.96, 2.48, 1.0-smoothstep(-.15, .13, d));
  float crest = exp(-width*d*d);
  float fold = sin(2.4*x + 1.72*z + .91*time);
  float ripple = sin(5.4*x - 4.7*z - 1.1*time);
  float peak = clock.y * (1.66 + .32*sin(.91*z + .87*time) + .19*cos(2.3*z - .66*time));
  float y = peak*crest + .27*fold + .09*ripple + .09*cos(9.2*z + 4.4*x)*crest - .68;
  float core = pow(grain.z, 3.8)*(1.0-spray);
  y -= core*(.40 + 1.55*crest);
  vec3 p = vec3(x - clock.z*.52*pow(crest, 3.2) + .21*core*crest, y, z + .025*sin(time*1.2 + 5.0*x));
  p.x -= spray*age*(.38+2.35*grain.z)*clock.w;
  p.y += spray*clock.w*(1.55*sin(age*2.7)*(.3+.7*grain.z) + .37*age);
  p.z += spray*(grain.z-.5)*age*2.2*clock.w;

  vec3 cameraPoint = camera(p);
  float perspective = 4.7/max(1.4, 4.7-cameraPoint.z);
  vec2 viewport = vec2(frame.x, 1.0);
  vec2 screen = cameraPoint.xy*.78*view.w*perspective/viewport+vec2(0, frame.y)-pan;
  if (pointer.w > 0.0) {
    vec2 delta = (screen-pointer.xy)*viewport;
    float r = length(delta);
    vec2 away = delta/max(r,.01);
    float weight = 1.0-smoothstep(0.0,pointer.z,r);
    screen += (away+vec2(-away.y*.6, away.x*.6+.22))*.17*pointer.w*weight*weight/viewport;
  }
  gl_Position = vec4(screen, -.16*cameraPoint.z, 1.0);
  float blur = frame.w*min(1.0, abs(cameraPoint.z-.6)*.46);
  float size = frame.z*view.w*pow(perspective,.71)*(.55+.72*grain.w);
  gl_PointSize = clamp(size*(1.0+1.6*blur)*(1.0+spray*.35), 1.2, 44.0);
  shape = vec3(spray, blur, lighting.w*(.14+.62*spray));

  float slope = -2.0*width*d*crest*peak + .59*cos(2.4*x + 1.72*z + .91*time);
  float dz = (.32 - .364*cos(ridgeAngle))*slope + .43*cos(2.4*x + 1.72*z + .91*time);
  vec3 n = normalize(camera(vec3(-slope, 1.0, -dz)));
  float sun = max(0.0, dot(n, light));
  float lee = 1.0-lighting.y*smoothstep(.04, .98, crest*max(0.0, slope*.74))*.88;
  float strata = .9+.10*sin(3.0*z+6.6*x + ripple*.36);
  float exposure = clamp((.21 + .75*pow(sun, .66))*lee*strata*(1.0-.17*core), 0.0, 1.0);
  float edge = pow(max(0.0, sun), 2.4)*smoothstep(.48, .98, crest)*(1.0-.54*grain.z);
  vec3 color = mix(dark, body, smoothstep(.02, .72, exposure));
  color = mix(color, rim, edge*.72);
  color = mix(color, rim, spray*(.23+.6*grain.z));
  color += rim*lighting.z*pow(fract(grain.x*39.0 + grain.z*71.0), 22.0)*(.08+.27*sun);
  float mist = smoothstep(.02, .18, age)*(1.0-smoothstep(.53, 1.0, age))*clock.w;
  tint = vec4(clamp(color*lighting.x*(.72+.35*grain.w),0.0,1.0), mix(1.0, mist, spray));
}
`;

export const surgeFragment = `
precision mediump float;
varying vec4 tint;
varying vec3 shape;
void main() {
  vec2 p = gl_PointCoord*2.0-1.0;
  p.x = (p.x + p.y*.40*shape.z) / (1.0+.95*shape.z);
  float r = dot(p,p);
  if (r >= 1.0 || tint.a < .025) discard;
  float light = mix(.70, 1.13, sqrt(max(0.0, 1.0-r)));
  float alpha = (1.0-smoothstep(mix(.71,.12,shape.y),1.0,r))*tint.a*(1.0-shape.y*.43);
  gl_FragColor = vec4(min(vec3(1.0), tint.rgb*light)*alpha, alpha);
}
`;
