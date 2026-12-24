// Analytic flows keep the scene seekable, including during offline export.
// Each point is shaded as a little sphere in the fragment shader.
export const sporeVertex = `#version 300 es
precision highp float;
in vec4 aGrain;
uniform vec4 uClock; // time, seed phase, form, motion mode
uniform vec4 uShape; // deformation, frequency, layer depth, aspect
uniform vec4 uMotion; // flow, turbulence, twist, pulse
uniform vec4 uView;  // yaw, elevation, roll, zoom
uniform vec4 uStyle; // size in pixels, release, crust, current heading
uniform vec2 uCenter;
uniform vec3 uLightDirection;
out float vCrust;
out float vExposure;
out float vVariation;
out float vDepthRadius;

const float tau = 6.28318530718;
vec2 rotate(vec2 p, float angle) {
  float c = cos(angle), s = sin(angle);
  return vec2(c*p.x-s*p.y, s*p.x+c*p.y);
}
vec3 view(vec3 p) {
  p.xz = rotate(p.xz, uView.x);
  p.yz = rotate(p.yz, uView.y);
  p.xy = rotate(p.xy, uView.z);
  return p;
}

void main() {
  float time = uClock.x, phase = uClock.y;
  float frequency = uShape.y, turbulence = uMotion.y;
  float heading = uStyle.w;
  float travel = time*uMotion.x;
  float beat = .5 + .5*sin(time*1.52 + phase);
  float rolling = uClock.w == 2.0 ? 1.8 : 1.0;
  float breathing = uClock.w == 1.0 ? 1.65 : .55;
  float budding = uClock.w == 3.0 ? 1.0 : 0.0;
  float rough = aGrain.w;
  float layer = pow(aGrain.z, 1.45);
  vec3 p;
  vec3 normal;
  float pattern;
  if (uClock.z > .5) {
    // Sample a deep sheet. Crossing waves travel at different speeds, and
    // the horizontal displacement keeps the grains moving over the crests.
    float width = max(1.7, 1.46*uShape.w);
    vec2 grid = vec2((2.0*aGrain.x-1.0)*width, (2.0*aGrain.y-1.0)*2.22);
    vec2 wave = rotate(grid, heading);
    float curl = rolling*uMotion.z*.55;
    float a = frequency*(2.15*wave.y + .70*wave.x) - travel*1.55 + phase;
    a += curl*sin(frequency*1.25*wave.x + travel*.71 + phase);
    float b = frequency*(1.85*wave.x - 1.13*wave.y) + travel*.85 - .7*phase;
    float c = frequency*(4.15*wave.y + 2.07*wave.x) - travel*2.15;
    float hump = sin(a)*.56 + sin(b)*.28 + sin(c)*(.05+.10*turbulence);
    float pulse = 1.0 + breathing*.46*uMotion.w*sin(time*1.52 + wave.x*.8);
    float bud = budding*pow(max(0.0, sin(a)), 6.0)*beat*.32;
    float height = uShape.x*pulse*(hump+bud);
    vec2 displaced = grid + rotate(vec2(.11*sin(b)*curl, .18*cos(a)*uShape.x), -heading);
    p = vec3(displaced.x, height - layer*.44*uShape.z, displaced.y);
    vec2 slope = uShape.x*pulse*frequency*(cos(a)*vec2(.392,1.204) + cos(b)*vec2(.518,-.316));
    slope = rotate(slope, -heading);
    normal = normalize(vec3(-slope.x, 1.0, -slope.y));
    pattern = .53 + .34*sin(a+.5*sin(b)) - .13*cos(c);
  } else {
    // Turn the starting sphere into connected lobes. Several broad folds
    // share the same spatial phase, including their highlighted crust.
    float latitude = 2.0*aGrain.y-1.0;
    float longitude = tau*aGrain.x;
    float ring = sqrt(max(0.0, 1.0-latitude*latitude));
    vec3 n = vec3(cos(longitude)*ring, latitude, sin(longitude)*ring);
    vec2 q = rotate(n.xz, heading);
    float twist = uMotion.z*rolling*(1.03*n.y + .32*sin(travel+n.y*2.6+phase));
    float a = frequency*(4.4*q.x + 3.2*n.y - 2.9*q.y) - travel + phase;
    float b = frequency*(3.25*q.y - 4.2*n.y + 1.1*q.x) + travel*.88 - phase;
    float c = frequency*(8.1*q.y + 4.5*n.y - 3.7*q.x) + travel*1.22;
    vec3 axis = normalize(vec3(.48*cos(travel*.54 + phase), .76, .64*sin(travel*.54 + phase)+.15));
    float lobe = pow(max(0.0, dot(n, axis)), 9.0);
    float mound = .29*sin(a + .55*sin(b)) + .20*cos(b) + .108*turbulence*sin(c);
    mound += lobe*(.21 + budding*.83*beat*beat);
    float radius = 1.0 + .64*uShape.x*mound
      + breathing*.11*uMotion.w*sin(time*1.52+n.y*2.0) - layer*.19*uShape.z;
    vec2 xz = rotate(n.xz, twist);
    normal = normalize(vec3(xz.x, n.y, xz.y));
    p = normal*radius;
    p.y += uShape.x*.17*cos(a*.81+q.y*2.3);
    p.xz += uShape.x*.16*vec2(cos(b),sin(a));
    pattern = .51 + .25*sin(1.05*a+.8*cos(c*.54)) + .18*cos(b*.83+sin(a));
  }
  // A smoothly faded excursion allows small groups to peel away and return.
  float event = pow(max(0.0, sin(time*(1.35+budding*.48)+rough*tau + phase)), 5.0);
  float lift = smoothstep(1.0-max(.001, uStyle.y*.53), 1.0, rough)*event*step(.0001, uStyle.y);
  p += normal * lift * (budding > .5 ? .68 : .36);
  p.xy += lift*vec2(.14*sin(travel+aGrain.x*9.0), .22);

  vec3 cameraPoint = view(p);
  vec3 macroNormal = normalize(view(normal));
  float magnification = 4.5/max(1.5, 4.5-cameraPoint.z);
  vec2 viewport = vec2(uShape.w, 1.0);
  gl_Position = vec4(cameraPoint.xy*.68*uView.w*magnification/viewport + uCenter,
    -.16*cameraPoint.z, 1.0);
  gl_PointSize = clamp(uStyle.x*uView.w*magnification*(.73+.50*rough)*(1.0+.45*lift), 1.15, 80.0);
  vCrust = smoothstep(.60-uStyle.z*.58, .77-uStyle.z*.58,
    pattern + .20*(rough-.5) - .22*layer);
  vCrust *= smoothstep(0.0, .13, uStyle.z);
  vCrust = mix(vCrust, 1.0, lift*.7);
  vExposure = clamp(.24 + .76*max(0.0, dot(macroNormal, uLightDirection)), 0.0, 1.0)
    * (1.0-.33*layer);
  vVariation = .60 + .54*rough - layer*.20;
  vDepthRadius = .0015 * magnification * (.73+.5*rough);
}
`;

export const sporeFragment = `#version 300 es
precision highp float;
uniform vec3 uDark;
uniform vec3 uCrust;
uniform vec3 uRim;
uniform vec3 uLightDirection;
uniform vec3 uLighting; // light level, gloss, rim strength
in float vCrust;
in float vExposure;
in float vVariation;
in float vDepthRadius;
out vec4 color;

void main() {
  vec2 point = gl_PointCoord*2.0-1.0;
  point.y = -point.y;
  float r = dot(point, point);
  if (r >= 1.0) discard;
  float front = sqrt(1.0-r);
  vec3 n = vec3(point, front);
  float direct = max(0.0, dot(n, uLightDirection));
  vec3 halfVector = normalize(uLightDirection+vec3(0,0,1));
  float specular = pow(max(0.0, dot(n, halfVector)), mix(12.0, 66.0, uLighting.y));
  float rim = uLighting.z*pow(1.0-front, 2.1)*max(0.0, dot(n, uLightDirection)+.25);
  vec3 diffuse = mix(uDark, uCrust, vCrust)*vVariation;
  diffuse *= (.22 + vExposure*(.48 + .69*direct))*uLighting.x;
  diffuse += (specular*.63*uLighting.y*(.22+.78*vExposure) + rim*.37)*uRim*uLighting.x;
  float alpha = 1.0-smoothstep(.78, 1.0, r);
  color = vec4(clamp(diffuse,0.0,1.0)*alpha, alpha);
  gl_FragDepth = gl_FragCoord.z - front*vDepthRadius;
}
`;
