// Pictures in brush and ink: a drawing for every story, scenes to stand in for one, and small ones for empty pages.
/* artFor(story, { ratio, family, told })   the story's own drawing (_data/drawings), or the scene that suits its words
   drawIn(picture, story)                   the brush at work, once, when a story opens
   art(name, { ratio, family })             one of the scenes below
   quietArt(name)                           "nothing", "saved" or "places": a small drawing without a ground
   ratio is "wide" (16:9) or "square"; family is a number or "f1", and without one the tint comes from around the picture.
   A drawing is a few cut-paper shapes, then brush strokes given as the points the hand passes through; js/pen.js turns each
   into an outline that swells, wavers and lifts. */
import { calm, html, raw } from "./dom.js";
import { stories } from "./model.js";
import { FINE, drawn, steps } from "./pen.js";

// ---------- The scenes, 320 by 180. "at" is the left edge of the square that is cut from the middle.
// mid and page are cut paper, ink is a solid black shape, a width is a brush stroke. What comes later lies on top.
const SCENES = {
  tree: [
    ["mid", "92 76 104 54 130 50 142 28 176 20 204 34 232 40 244 68 232 94 200 98 178 112 146 102 112 106"],
    ["15>9", "158 188 161 164 158 142 161 120"],
    ["8>4", "161 126 152 106 134 96 124 78;160 122 168 102 163 82 170 58"],
    ["7>3.5", "163 132 178 114 200 106 214 86"],
    ["4>1.6", "125 80 112 72 108 54;130 90 138 74 134 58;169 60 164 46 170 32;164 74 180 62 186 44;213 88 214 70 226 56;203 105 218 102 234 90;164 96 150 84 146 66"],
    ["3>1.4", "148 104 132 108 114 100;184 111 192 96 188 80;115 75 104 72 97 76"],
  ],
  ship: [
    ["mid", "86 96! 114 110 160 115 208 111 248 97! 238 122 216 134 160 138 114 136 98 121"],
    ["page", "131 35! 168 33! 178 46 174 59! 152 52 126 59! 135 47"],
    ["page", "123 64! 174 62! 186 80 180 97! 151 89 118 98! 129 80"],
    ["page", "198 51! 228 49! 236 60 232 69! 215 65 195 70! 201 60"],
    ["page", "194 75! 233 73! 243 85 237 95! 215 90 191 96! 199 85"],
    ["5>3.4", "148 112 147 64 149 12;214 109 212 70 214 30"],
    ["4.4", "124 36 149 33 174 33;117 65 150 62 180 62;193 52 213 49 233 49;189 76 214 73 239 73"],
    ["2.8", "169 34 179 46 174 60! 152 52 125 60! 135 47 131 36;175 63 187 80 180 98! 151 90 117 99! 129 80 123 66;229 50 237 60 232 70! 215 66 194 71! 201 60 198 52;234 74 244 85 237 96! 215 91 190 97! 199 85 194 76"],
    ["6", "76 76 82 96 92 117 106 133 136 138 176 139 210 135 230 120 246 93"],
    ["4.6>3.4", "81 91 112 107 160 112 208 108 246 94 278 75"],
    ["4>2.4", "72 78 90 81 106 90 116 101"],
    ["2>1.4", "214 33 242 58 272 78;148 16 116 52 80 77"],
    ["4>2", "46 153 62 147 94 153 110 150;236 149 260 145 284 150"],
  ],
  steamer: [
    ["page", "92 106! 94 84! 222 82! 228 104!"],
    ["page", "112 84! 114 70! 204 69! 208 83!"],
    ["mid", "130 70! 123 36! 141 34! 149 69!"],
    ["mid", "176 69! 169 35! 187 33! 195 68!"],
    ["ink", "36 92! 100 103 180 104 240 99 282 84! 273 100 268 118 267 135! 160 139 72 137! 54 127 43 110"],
    ["page", "46 106 160 115 273 101! 272 105! 160 119 48 110!"],
    ["4.4", "130 71 126 52 122 35 142 33 145 50 149 70;176 70 172 52 168 34 188 32 191 50 195 69"],
    ["7", "124 40 142 38;170 39 188 37"],
    ["3.8", "93 100 93 84 150 84 223 82 228 100;111 84 114 70 160 70 205 69 209 82"],
    ["4.4", "106 93 107 93;122 93 123 93;138 93 139 93;154 93 155 93;170 93 171 93;186 92 187 92;202 92 203 92"],
    ["7>2", "130 26 118 15 98 22 78 13 56 21 32 14"],
    ["5>1.6", "177 24 164 14 146 18 130 10"],
    ["3>2", "66 97 62 44;248 95 252 42"],
    ["2>1.4", "252 45 264 66 277 85;62 47 50 70 41 92"],
    ["4>2", "278 131 290 128 304 131;12 147 26 142 42 144 60 148 76 145;106 158 122 153 140 155 160 159 178 156;222 151 238 146 254 148 274 152 290 149"],
  ],
  river: [
    ["page", "98 13 107 16 112 25 109 35 99 40 88 37 83 28 88 17"],
    ["mid", "-6 88! 60 78 120 82 180 77 250 80 330 70! 330 190! -6 190!"],
    ["page", "202 77! 176 84 142 93 136 100 150 110 182 120 184 134 150 152 84 186! 202 186! 226 160 236 138 214 118 178 107 172 100 190 90 210 78!"],
    ["4>3", "-4 74 30 60 62 64 98 48 132 56 158 72"],
    ["4>3", "134 58 164 62 196 42 232 34 272 52 324 46"],
    ["3.4", "-4 88 60 78 120 82 196 78;214 78 250 80 324 71"],
    ["2.4>6", "202 78 176 84 142 93 136 100 150 110 182 120 184 134 150 152 84 186"],
    ["2.4>6", "212 78 190 90 172 100 178 107 214 118 236 138 226 160 202 186"],
    ["ink", "249 121 242 114 243 102 250 85! 257 102 257 114"],
    ["ink", "266 117 260 111 261 102 267 90! 273 102 272 111"],
    ["2.6", "249 127 249 114;266 122 266 111"],
    ["3>1.6", "160 164 174 160 190 164;196 142 206 139 216 142;60 118 74 114 88 117;36 146 54 141 72 144"],
  ],
  cabin: [
    ["page", "100 82! 226 80! 228 142! 100 144!"],
    ["mid", "76 86! 102 52! 215 50! 243 83!"],
    ["ink", "138 143! 137 104! 160 103! 161 142!"],
    ["5.6", "77 86 92 67 107 48;103 49 160 48 222 46;217 45 232 63 249 82"],
    ["4.6", "76 85 160 83 249 81"],
    ["4", "102 84 103 112 101 146;226 82 227 112 227 144"],
    ["4.2", "91 97 114 96 136 97;162 96 186 97;214 96 238 95;93 112 114 113 135 111;163 111 188 112;214 111 236 112;90 128 112 127 136 128;163 127 200 128 239 126"],
    ["3", "190 95 189 114;212 94 212 114;188 96 213 95;188 114 214 113;201 96 201 113"],
    ["4.6", "194 47 194 32;212 46 211 32;190 32 216 30"],
    ["3", "114 62 128 61;146 72 160 71;176 60 190 60;206 70 220 69;104 74 116 73"],
    ["4>1.6", "203 26 199 20 206 15 202 9"],
    ["4.8", "52 147 100 146 160 145 214 145 274 147"],
    ["4>3", "141 149 134 160 116 168 104 186;162 148 160 160 148 170 144 186"],
  ],
  church: [
    ["mid", "158 80! 226 76! 253 107! 158 111!"],
    ["page", "122 68! 154 67! 155 144! 122 144!"],
    ["page", "156 106! 238 103! 238 143! 156 144!"],
    ["ink", "119 69! 138 28! 158 67!"],
    ["4.6", "138 32 138 10;130 17 147 16"],
    ["4.8", "115 69 138 67 162 67"],
    ["4.8", "122 68 123 106 121 146;155 68 154 106 155 144"],
    ["5.4", "155 77 190 74 224 71;221 70 236 88 252 106"],
    ["4.2", "156 107 200 105 253 104;238 106 239 124 238 144"],
    ["ink", "130 145! 130 122 138 113 147 122 148 145!"],
    ["6>5", "178 118 179 132;198 117 198 131;218 116 218 130"],
    ["4", "138 82 138 93"],
    ["4.8", "72 146 120 146 180 144 226 144 284 147"],
    ["4>3", "131 149 126 160 108 168 92 186;148 149 152 160 148 172 158 186"],
    ["3.4>1.6", "82 145 78 134;87 145 88 131;264 146 268 135;270 146 278 137"],
  ],
  street: [
    ["mid", "66 83! 114 81! 115 148! 66 148!"],
    ["page", "118 66! 141 40! 163 64! 163 144! 118 144!"],
    ["page", "164 54! 210 52! 210 144! 164 144!"],
    ["mid", "213 86! 260 84! 261 148! 213 148!"],
    ["mid", "162 108! 211 106! 218 120! 156 122!"],
    ["5", "71 146 72 112 70 79;64 80 92 78 120 78"],
    ["5.6", "110 73 126 56 141 39;138 38 153 53 170 71"],
    ["4.6", "119 146 119 106 118 66;163 146 163 100 163 54"],
    ["5", "157 55 184 53 217 52;210 146 209 100 211 53"],
    ["4.6", "210 82 234 80 262 80;256 81 257 112 256 145"],
    ["6>5", "84 92 84 103;103 91 103 102;133 76 133 89;150 75 150 88;178 65 178 79;196 64 196 78;225 93 225 103;243 92 243 102"],
    ["3.6", "163 109 188 107 212 107;162 108 155 122 186 120 219 121 211 106;178 109 174 120;194 108 196 119"],
    ["ink", "132 145! 131 116! 148 115! 149 144!"],
    ["3.6", "176 144 176 128 197 127 198 144;84 144 84 122 101 121 102 144;226 144 226 122 243 121 243 144"],
    ["5", "34 147 100 146 160 145 220 145 292 147"],
    ["4>3", "280 146 281 92"],
    ["ink", "274 78! 287 77! 284 93! 277 93!"],
    ["3.4>2", "271 77 280 74 290 76;280 74 280 68"],
    ["3.6>2", "66 164 92 161 122 163;170 166 200 162 236 165"],
  ],
  wagon: [
    ["mid", "98 98! 230 96! 224 119! 105 120!"],
    ["page", "100 94! 92 66 97 40! 128 50 160 52 196 48 230 35! 231 66 221 93!"],
    ["3>2", "-4 118 28 104 60 101 86 108;234 104 262 90 290 88 324 100"],
    ["5.4", "101 96 92 68 97 39 128 50 160 52 196 48 230 34 232 66 221 95"],
    ["3", "127 51 122 70 126 92;160 53 157 72 161 92;195 50 197 70 194 92"],
    ["5", "90 96 160 94 233 92;95 96 101 117 160 116 219 115 227 94"],
    ["5", "122 102 104 107 95 125 102 143 120 150 138 143 145 126 138 109 119 102"],
    ["5", "203 112 188 117 182 131 188 145 202 151 216 145 222 131 217 118 201 112"],
    ["3", "120 104 120 148;98 126 143 126;105 111 136 141;135 110 105 142;202 114 202 148;185 131 220 131;190 118 215 144;214 118 190 144"],
    ["8", "120 126 120.6 126.6;202 131 202.6 131.6"],
    ["4.4>3", "222 114 244 126 274 130"],
    ["4.8", "22 156 90 153 230 154 304 151"],
    ["4>2", "62 171 138 170"],
  ],
  ledger: [
    ["page", "90 38! 215 23! 230 141! 104 158!"],
    ["mid", "190 30! 220 26! 236 139! 206 144!"],
    ["5", "88 38 150 31 216 23;214 22 221 82 230 142;232 140 170 149 101 159;104 159 97 98 89 36"],
    ["2.8", "94 62 150 55 218 47;185 29 192 86 200 146"],
    ["3.6", "112 50 118 42 123 50 130 42 136 48 144 43 152 46"],
    ["3>2.2", "106 76 112 71 118 77 126 71 136 75 150 69 166 70;108 92 116 87 122 93 132 86 144 90 156 85;110 108 116 103 124 109 134 103 142 107 156 102 172 102;112 124 120 119 128 125 138 118 150 122;114 141 122 135 130 141 140 135 150 138"],
    ["3>2.2", "200 62 210 60;202 78 214 77;204 94 211 93;206 110 217 108;208 126 216 125"],
    ["7>5", "266 58 244 88 222 116"],
    ["5>0.8", "222 116 213 127 206 140"],
    ["2>1", "184 137 192 143 199 138 206 141"],
  ],
  letter: [
    ["mid", "130 28! 258 42! 249 120! 122 106!"],
    ["page", "76 62! 204 48! 216 134! 88 150!"],
    ["4.2", "132 26 196 33 260 41;259 40 255 80 250 122"],
    ["3", "226 62 236 58 242 64 249 60;222 76 232 72 240 78;222 91 230 87 238 92 246 88"],
    ["5.4", "75 62 140 54 206 47;204 46 210 90 217 136;218 134 150 141 86 151;89 151 82 106 75 60"],
    ["4.4", "77 63 108 90 136 108 148 112 158 106 182 80 204 49"],
    ["2.8", "89 149 106 130 126 111;216 133 194 116 172 98"],
    ["ink", "137 98 148 93 160 97 165 108 160 119 149 123 137 119 132 109"],
  ],
  map: [
    ["page", "76 50! 118 36! 160 52! 202 38! 246 52! 246 148! 202 134! 160 148! 118 132! 76 146!"],
    ["mid", "76 80! 98 78 118 90 142 86 160 98 184 92 202 104 226 98 246 108! 246 128! 224 118 202 124 182 112 160 118 142 106 118 110 98 98 76 102!"],
    ["5", "74 51 96 43 118 36;118 36 139 44 160 52 181 45 202 38;202 38 224 45 248 53;246 52 247 98 246 150;248 148 224 141 202 134;202 134 181 141 160 148 139 140 118 132;118 132 97 139 74 147;76 148 75 96 76 49"],
    ["2.8", "118 38 119 84 118 130;160 54 159 100 160 146;202 40 203 86 202 132"],
    ["4.4", "94 126 99 119;104 112 109 105;115 98 122 92;130 87 138 84;146 81 154 78;163 76 171 76;179 76 187 77;195 78 203 77;210 75 217 71"],
    ["4.8", "222 58 234 72;235 58 222 73"],
    ["8", "91 131 91.6 131.6"],
    ["3", "88 68 95 60 102 67;98 64 104 58 112 66;174 132 180 124 187 131"],
  ],
  grave: [
    ["mid", "138 60 146 36 172 30 190 14 222 18 246 8 278 28 292 58 278 82 250 80 226 94 200 80 166 86"],
    ["page", "98 146! 98 104 108 86 126 80 144 87 153 104 154 146!"],
    ["12>7", "234 148 226 122 232 98 224 74"],
    ["5>2", "230 102 210 82 198 60 180 48;225 78 230 56 220 34;231 96 250 76 266 60;208 80 190 78 172 70"],
    ["3>1.4", "250 76 264 78 276 72;228 56 240 46 246 34;199 62 200 48 194 36"],
    ["5.4", "98 148 97 104 107 86 126 80 144 87 153 104 154 147"],
    ["3.4", "114 106 138 105;118 118 134 117"],
    ["4.8", "44 149 100 147 160 148 230 147 292 150"],
    ["3.4>1.4", "88 146 83 134;93 146 93 132;160 146 164 133;166 146 175 136;254 147 258 135;260 147 270 138"],
    ["3>1.6", "118 166 138 163 160 166;196 168 214 165 232 168"],
  ],
  field: [
    ["page", "237 24 247 28 251 38 246 48 235 51 225 46 221 36 226 27"],
    ["mid", "48 68 44 54 52 42 66 38 80 43 86 56 80 68!"],
    ["mid", "-6 82! 80 72 160 70 240 74 330 66! 330 118! 300 127 200 140 144 145 94 152 -6 163!"],
    ["4.6", "-4 82 80 71 160 69 240 73 324 66"],
    ["5>2", "66 71 66 58 64 48;66 60 73 52"],
    ["3", "150 71 100 82 40 104;166 71 140 86 118 107;182 72 184 88 192 106;200 73 228 86 262 104;216 73 262 84 314 98"],
    ["9>7", "34 174 35 132 33 92"],
    ["7>5.6", "94 162 94 128 95 98"],
    ["5.6>4.6", "144 153 143 126 144 101"],
    ["4.6>3.4", "186 146 187 103;221 140 221 104"],
    ["3.4>2.6", "251 136 252 105;277 132 277 106"],
    ["6.5>2.4", "-6 110 34 107 94 110 144 109 200 112 300 110"],
    ["6.5>2.4", "-6 134 34 131 94 129 144 126 200 124 300 118"],
    ["6.5>2.4", "-6 160 34 155 94 150 144 143 200 138 300 126"],
    ["3.4>1.6", "128 170 124 160;134 170 134 158;212 160 208 152;217 160 218 150"],
  ],
  bridge: [
    ["mid", "-6 146! 80 142 160 144 240 142 330 146! 330 190! -6 190!"],
    ["page", "-6 114! 40 102 96 82 160 74 226 82 280 102 330 116! 330 144! 212 144! 204 116 160 98 116 116 108 144! -6 146!"],
    ["5.6", "-4 114 40 102 96 82 160 74 226 82 280 102 324 115"],
    ["3.4", "-4 126 44 113 98 94 160 86 224 94 278 113 324 127"],
    ["5.6", "106 148 114 120 134 105 160 99 186 105 206 120 214 148"],
    ["3", "120 104 126 110;141 95 144 101;160 91 160 96;179 95 176 101;200 104 194 110"],
    ["3.2", "58 126 72 124;40 136 54 135;76 137 90 136;240 125 254 126;228 136 242 137;268 136 282 138"],
    ["4>2", "20 156 40 151 62 152 84 158 108 153;134 160 150 156 168 159 186 164 206 158;232 154 250 150 270 153 296 151;84 174 104 169 126 173;218 174 238 170 262 174"],
    ["7>4", "40 98 38 76 40 58"],
    ["3>1.4", "39 80 28 66 26 54;40 74 52 62 54 50;40 60 38 48 42 38"],
  ],
  shop: [
    ["mid", "-6 137! 160 135 330 138! 330 190! -6 190!"],
    ["page", "72 86 78 77! 105 76! 113 86 113 131! 71 132!"],
    ["page", "128 132! 127 98 138 86! 138 67! 151 67! 151 86! 163 98 163 131!"],
    ["5", "79 76 71 86 70 108 72 133;105 76 113 86 115 108 113 132"],
    ["4.6", "73 74 91 73 112 73;76 74 75 62 91 60 109 62 109 73"],
    ["ink", "72 98! 113 97! 114 117! 71 118!"],
    ["4.8", "139 66 138 84 128 98 128 132;151 66 151 84 162 98 163 132"],
    ["5.4", "134 66 156 65"],
    ["5>4", "145 63 145 56"],
    ["2.8", "128 104 145 103 162 104;129 122 145 123 162 121;134 114 139 109 143 115 148 109 156 113"],
    ["5.4", "214 131 213 94 214 54;198 131 230 130"],
    ["4.4", "184 66 214 59 244 57"],
    ["2.2", "186 67 176 97;187 68 197 97;242 59 233 87;243 59 253 87"],
    ["4.4", "171 97 178 104 187 106 196 103 202 97;228 87 235 94 243 96 251 93 258 87"],
    ["5.6", "-4 135 80 134 160 133 240 133 324 135"],
    ["3.4", "-4 148 100 147 220 147 324 148"],
    ["3", "56 150 57 184;160 150 159 184;264 150 265 184"],
  ],
  book: [
    ["mid", "58 66! 156 80! 160 84! 168 79! 264 64! 270 142! 170 152! 160 158! 150 152! 50 144!"],
    ["page", "160 70! 140 52 108 48 72 58! 64 134! 102 124 138 130 160 146!"],
    ["page", "160 70! 180 50 214 46 250 56! 256 132! 216 122 182 128 160 146!"],
    ["5.4", "161 72 141 53 108 48 70 59;73 57 69 94 63 136;62 135 102 124 138 130 161 147"],
    ["5.4", "160 71 180 50 214 46 252 57;249 55 253 92 257 134;258 133 216 122 182 128 160 147"],
    ["4>3", "160 72 162 106 160 144"],
    ["3>2", "88 72 112 66 138 74;86 87 110 81 138 88;84 102 108 96 126 100;182 73 208 65 234 70;182 88 208 80 236 85;183 103 208 95 238 100;184 117 200 112 214 111"],
    ["2.4", "58 144 100 134 136 138 158 152;262 142 218 132 184 137 163 152"],
    ["5>3", "168 148 172 160 166 172"],
  ],
};
// The square cut from each scene: left, top, side. Scenes that run off the lower edge keep it.
const SQUARE = {
  tree: [72, -8, 188], ship: [68, -12, 212], steamer: [92, -16, 196], river: [81, -11, 191], cabin: [60, -22, 202], church: [84, -14, 194],
  street: [58, -14, 212], wagon: [60, -12, 212], ledger: [70, -8, 200], letter: [62, -16, 210], map: [60, -6, 200], grave: [80, -26, 218],
  field: [16, -4, 184], bridge: [62, -16, 196], shop: [62, -20, 200], book: [56, -6, 208],
};
export const scenes = Object.keys(SCENES);

const made = new Map(); // whatever is drawn -> its paths
const pathsOf = (key, marks) => made.get(key) || (made.set(key, drawn(marks)), made.get(key));
// label: what is drawn, for a picture that stands on its own. Beside its own title a picture stays silent.
function svg(paths, square, { family, ratio = "wide", label } = {}) {
  const tint = !family ? "" : /^f\d$/.test(family) ? family : "f" + (((+family - 1) % 4) + 1);
  const [x, y, side] = square;
  const box = (ratio === "square" ? [x, y, side, side] : [0, 0, 320, 180]).map((v) => v * FINE).join(" ");
  return html`<svg class="scene ${tint}" viewBox="${box}" preserveAspectRatio="xMidYMid slice" role="img" ${label ? html`aria-label="${label}"` : raw('aria-hidden="true"')} focusable="false">${raw(paths)}</svg>`;
}
export function art(name, options) {
  const key = SCENES[name] ? name : "tree";
  return svg(pathsOf(key, SCENES[key]), SQUARE[key], options);
}

// ---------- For empty pages: no ground, thinner ink
const QUIET = {
  // a branch with no one on it
  nothing: [
    ["mid", "36 62 30 40 48 24 74 26 92 12 120 16 134 36 124 58 96 62 70 76"],
    ["6>2", "14 84 44 74 76 68 106 50 144 38"],
    ["3.4>1.2", "46 74 56 58 54 40;78 67 94 74 116 74;102 52 108 38 104 24;56 56 68 48 72 36;124 44 134 52 148 53"],
    ["mid", "104 90! 112 78 126 75 140 80! 132 92 118 96"],
    ["2.4>1.2", "98 94 112 87 134 81"],
  ],
  // a keepsake box, open and empty
  saved: [
    ["page", "46 36! 34 10! 116 6! 116 34!"],
    ["mid", "36 48! 46 35! 116 33! 128 46!"],
    ["page", "36 48! 128 46! 123 86! 42 89!"],
    ["3.4", "46 36 39 23 33 9;32 10 74 7 118 5;116 5 117 20 116 34"],
    ["2.6", "36 48 46 35;46 36 80 34 116 33;116 33 128 46"],
    ["3.8", "34 48 80 46 130 46;36 48 38 68 43 90;41 89 82 88 125 86;128 46 126 66 123 87"],
    ["ink", "76 47! 88 46! 88 58! 77 59!"],
  ],
  // a signpost with nothing written on it
  places: [
    ["mid", "4 90! 30 72 62 70 92 78 122 66 156 88! 156 94! 4 94!"],
    ["page", "80 20! 122 16! 133 25! 124 36! 81 38!"],
    ["page", "80 44! 42 42! 32 52! 43 61! 80 61!"],
    ["5>4", "80 92 81 50 80 10"],
    ["3.4", "79 20 100 18 122 15;121 15 133 25;133 25 124 37;125 36 104 37 79 39"],
    ["3.4", "81 44 62 43 41 42;42 41 32 52;31 51 43 62;42 61 62 62 81 61"],
    ["3.4", "8 93 50 91 100 92 152 92"],
    ["2.4>1.2", "70 91 66 82;91 91 95 81"],
  ],
};
export const quietArt = (name) => {
  const marks = QUIET[name] || QUIET.nothing;
  return html`<svg class="scene sketch" viewBox="0 0 800 500" role="img" aria-hidden="true" focusable="false">${raw(pathsOf(marks, marks))}</svg>`;
};

// ---------- Which scene for which story
// Plain words only, so that any family's stories work. A scene shows the kind of thing a story talks about, never a fact.
const ABOUT = {
  shop: /\b(stores?|storefront|shop\w*|druggist|pharmac\w+|apothecary|merchants?|barber\w*|tavern|printer|tailor|grocer\w*)\b/gi,
  steamer: /\b(steam(?:ship|er)s?|SS|passengers?|aboard|manifest|liner|crossing)\b/gi,
  ship: /\b(ships?|sail(?:ed|ing|ors?|s)?|vessels?|voyages?|seafar\w+|mariners?|longboat|refugees?|emigrated)\b/gi,
  church: /\b(church\w*|chapel|parish\w*|monastery|convent|cloister|baptis\w+|minister|preacher|deacon)\b/gi,
  wagon: /\b(wagons?|migrat\w+|westward|overland|journey)\b/gi,
  field: /\b(farm\w*|fields|plantation|acres|estate|harvest|tobacco|vineyards?|winegrowers|orchard)\b/gi,
  river: /\b(rivers?|creek|fork|valley|fish\w+)\b/gi,
  bridge: /\b(bridges?|roads?|across|border)\b/gi,
  cabin: /\b(log|cabin|frontiers?|settlers?|settled|pioneers?|homestead\w*|household|roof)\b/gi,
  street: /\b(towns?|streets?|city|mayor|village|neighbou?rs?)\b/gi,
  grave: /\b(graves?|gravestones?|buried|burial|cemetery|memorials?|remembers?|obituary|tomb\w*)\b/gi,
  letter: /\b(letters?|tribute|wrote|signed|signature|correspond\w+|postcards?|wills)\b/gi,
  map: /\b(survey\w*|maps?|tracts?|boundary|lead|leads|trail|following|search|clues?)\b/gi,
  ledger: /\b(census|ledgers?|taxe?s?|enumerator|lists?|pension|records?|index)\b/gi,
  book: /\b(genealog\w+|bible|books?|published|taught|teach\w+|school\w*|librarian|newspapers?|courier)\b/gi,
  tree: /\b(family trees?|trees|roots|branch\w*|pedigree|descend\w+|ancest\w+|kin)\b/gi,
};
// Things of their time: from and to which year a story may show them.
const ERA = { ship: [0, 1865], wagon: [0, 1890], cabin: [0, 1890], steamer: [1830, 1960] };
const inEra = (s, [from, to]) => {
  const years = (String(s.when || "").match(/\d{4}/g) || []).map(Number);
  return !years.length || (Math.min(...years) <= to && Math.max(...years) >= from);
};
const ANY = ["tree", "book", "ledger", "letter", "map"]; // these suit whatever the archive holds
const textOf = (s) => [s.text ?? s.essay ?? []].flat().join(" ");
// How well each scene suits a story: a word in the title counts far more than words in the text.
const suits = (s) => {
  const found = (text, test) => new Set((String(text || "").match(test) || []).map((w) => w.toLowerCase())).size;
  return Object.entries(ABOUT)
    .filter(([name]) => !ERA[name] || inEra(s, ERA[name]))
    .map(([name, test]) => [name, found(s.title, test) * 5 + Math.min(3, found(textOf(s), test))])
    .filter(([, score]) => score)
    .sort((a, b) => b[1] - a[1]);
};
const year = (s) => +(String(s.when).match(/\d{4}/) || [9999])[0];
let chosen = new Map();
let counted = 0;
// Settled for all stories at once, the clearest matches first, so that a scene comes back only when the others are used
// and never beside itself, whether the stories stand in the order of the data or of their years.
function choose() {
  chosen = new Map();
  counted = stories.length;
  const beside = new Map(stories.map((s) => [s, new Set()]));
  const byYear = [...stories.slice(0, 1), ...stories.slice(1).sort((a, b) => year(a) - year(b) || stories.indexOf(a) - stories.indexOf(b))];
  for (const list of [stories, byYear])
    list.forEach((s, i) => list.slice(i + 1, i + 3).forEach((x) => (beside.get(s).add(x), beside.get(x).add(s))));
  const used = (name) => [...chosen.values()].filter((n) => n === name).length;
  const free = (s, name) => ![...beside.get(s)].some((x) => chosen.get(x) === name);
  const bare = stories.filter((s) => !s.drawing);
  const wishes = bare.flatMap((s, i) => suits(s).map(([name, score]) => ({ s, i, name, score }))).sort((a, b) => b.score - a.score || a.i - b.i);
  for (const most of [1, 2])
    for (const { s, name } of wishes) if (!chosen.has(s) && used(name) < most && free(s, name)) chosen.set(s, name);
  for (const s of bare)
    if (!chosen.has(s)) chosen.set(s, ANY.filter((name) => free(s, name)).sort((a, b) => used(a) - used(b))[0] || scenes.find((name) => free(s, name)) || "tree");
}
export function sceneFor(story) {
  if (counted !== stories.length) choose();
  return chosen.get(story) || suits(story)[0]?.[0] || "tree";
}
// The drawing made for this story, or else the scene that suits it. told: say what is drawn to those who cannot see it.
const marksOf = (story) => story.drawing?.marks || SCENES[sceneFor(story)];
export function artFor(story, { told, ...options } = {}) {
  const own = story.drawing;
  if (!own) return art(sceneFor(story), options);
  return svg(pathsOf(own, own.marks), own.square?.length === 3 ? own.square : [70, 0, 180], { ...options, label: told && own.title });
}

// ---------- The brush at work
/* drawIn(picture, story)   draws the ink of a story's picture stroke by stroke, once per story and visit. Call it right after
   the picture is put on the page. The paper shapes lie there from the start, so nothing around the picture moves. */
const TIME = 1100; // milliseconds, however much there is to draw
const seen = "family:drawn";
const already = (id) => {
  try {
    const list = JSON.parse(sessionStorage.getItem(seen) || "[]");
    if (list.includes(id)) return true;
    sessionStorage.setItem(seen, JSON.stringify([...list, id]));
    return false;
  } catch {
    return true; // nowhere to remember it: better never than every time
  }
};
export function drawIn(picture, story) {
  if (!picture || calm.matches || document.hidden || matchMedia("print").matches || already(story.n)) return;
  const whole = picture.innerHTML;
  const marks = steps(marksOf(story));
  picture.innerHTML = marks.map(({ kind, d }) => `<path class="${kind}" d="${kind === "ink" ? "" : d}"/>`).join("");
  // A long stroke takes longer than a short one, but not in proportion: the hand speeds up.
  const paths = [...picture.children];
  const work = marks.flatMap((m, i) => (m.kind === "ink" ? [{ ...m, path: paths[i], takes: 6 + Math.sqrt(m.long) }] : []));
  const all = work.reduce((sum, m) => sum + m.takes, 0);
  let from = 0;
  for (const m of work) {
    m.from = from / all;
    from += m.takes;
    m.to = from / all;
  }
  let frame = 0;
  const finish = () => {
    cancelAnimationFrame(frame);
    removeEventListener("beforeprint", finish);
    document.removeEventListener("visibilitychange", finish);
    picture.innerHTML = whole;
  };
  addEventListener("beforeprint", finish);
  document.addEventListener("visibilitychange", finish);
  let began = 0;
  const step = (now) => {
    began ||= now;
    const t = (now - began) / TIME;
    if (t >= 1 || !picture.isConnected) return finish();
    for (const m of work) {
      if (m.done || t < m.from) continue;
      const part = Math.min(1, (t - m.from) / (m.to - m.from));
      m.path.setAttribute("d", part === 1 || !m.upTo ? m.d : m.upTo(part));
      m.done = part === 1;
    }
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}
