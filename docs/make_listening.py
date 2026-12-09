"""英語リスニング模試（サンプル）の問題PDF・解答PDF・音声を作る。内容はすべてオリジナル。
出力: <out>/listening-q.pdf, listening-a.pdf, listening.mp3, listening.json（問題ごとのページ・音声位置・見出し）"""
import json, os, subprocess, sys, tempfile
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
W, H = A4

# ---------- 問題 ----------
P1 = [  # 写真の描写: (見出し, 絵の種類, 選択肢A-D, 正解)
    ('ノートパソコンとカップ', 'laptop', ['A laptop is being carried out of the room.', 'A cup has been placed next to a laptop.', 'Some papers are scattered on the floor.', 'A lamp is hanging from the ceiling.'], 'B'),
    ('木のそばの自転車', 'bike', ['A bicycle is parked beside a tree.', 'A man is riding a bicycle.', 'Leaves are being swept into a pile.', 'A tree is being planted.'], 'A'),
    ('ドアの前の箱', 'boxes', ['A door has been painted red.', 'Boxes are being loaded onto a truck.', 'Some boxes are stacked near a door.', 'A window is wide open.'], 'C'),
    ('ソファの上の時計', 'clock', ['A sofa is being moved.', 'Cushions are piled on the floor.', 'A picture is leaning against a wall.', 'A clock is mounted above a sofa.'], 'D'),
    ('浜辺のパラソル', 'beach', ['People are swimming in the sea.', 'An umbrella has been set up on the sand.', 'A boat is tied to a pier.', 'Chairs are being folded.'], 'B'),
    ('バス停のバス', 'bus', ['A bus has stopped at a bus stop.', 'Passengers are boarding a train.', 'A sign is being repaired.', 'The road is closed for construction.'], 'A'),
]
P2 = [  # 応答: (見出し, 問いかけ, A-C, 正解)
    ('会議の時間', 'What time does the meeting start?', ['In the conference room.', 'At two thirty.', 'Yes, I started it.'], 'B'),
    ('資料の場所', 'Where did you put the sales report?', ['On your desk.', 'It sold very well.', 'Next Monday.'], 'A'),
    ('ランチの誘い', 'Would you like to have lunch together?', ['I already ate, thanks.', 'The lunch menu.', 'He likes it.'], 'A'),
    ('担当者', 'Who is in charge of the new project?', ['Since last week.', 'Ms. Lee is.', 'A new computer.'], 'B'),
    ('窓', "Can you open the window, please?", ['Sure, no problem.', 'It opens at nine.', 'A window seat.'], 'A'),
    ('遅れた理由', 'Why was the train late this morning?', ['About ten minutes.', 'There was heavy snow.', 'Platform three.'], 'B'),
    ('予約', 'Have you booked the hotel yet?', ['A very good book.', 'The hotel is downtown.', 'Not yet, I will do it today.'], 'C'),
    ('印刷', 'How many copies should I print?', ['Twenty, please.', 'The printer is new.', 'In black and white.'], 'A'),
    ('付加疑問', "You're coming to the party, aren't you?", ['It was a great party.', "Yes, I'll be there.", 'At the community center.'], 'B'),
    ('提案', "Why don't we take a short break?", ['Because it broke.', 'That sounds good.', 'For about an hour.'], 'B'),
    ('選択', 'Do you prefer coffee or tea?', ['Tea, please.', 'Yes, I do.', 'In the kitchen.'], 'A'),
    ('締切', 'When is the deadline for the report?', ['This Friday.', 'Very interesting.', 'To the manager.'], 'A'),
    ('手伝い', 'Could you help me move these chairs?', ['The chairs are comfortable.', "Of course. Where to?", 'I moved last year.'], 'B'),
    ('感想', 'How was your trip to Osaka?', ['By bullet train.', 'It was really fun.', 'For three days.'], 'B'),
]
P3 = [  # 会話: (見出し, [(話者, せりふ)], [(問い, A-D, 正解)])
    ('オフィスのプリンター', [('W', "Excuse me, Tom. The printer on the third floor isn't working again."),
                         ('M', "Oh no. I'll call the repair company right away. Can you use the one on the second floor for now?"),
                         ('W', "Sure. I need to print the handouts for this afternoon's meeting, so I'll go there now.")],
     [('What is the problem?', ['A meeting was canceled.', 'A printer is broken.', 'A room is locked.', 'A handout is missing.'], 'B'),
      ('What will the man do?', ['Print some handouts.', 'Go to the second floor.', 'Call a repair company.', 'Lead a meeting.'], 'C'),
      ('What does the woman need to print?', ['Handouts for a meeting.', 'A sales report.', 'A train schedule.', 'A menu.'], 'A')]),
    ('レストランの予約', [('M', "Hello, I'd like to book a table for four people this Saturday evening."),
                      ('W', "I'm sorry, we're fully booked on Saturday. We have a table available on Sunday at seven, though."),
                      ('M', "Sunday works. Could we have a table by the window?")],
     [('Why is the man calling?', ['To cancel an order.', 'To make a reservation.', 'To ask for directions.', 'To apply for a job.'], 'B'),
      ('What problem does the woman mention?', ['The restaurant is closed.', 'The price has gone up.', 'There are no tables on Saturday.', 'The chef is absent.'], 'C'),
      ('What does the man request?', ['A larger room.', 'A table by the window.', 'A discount.', 'An earlier time.'], 'B')]),
    ('図書館の本', [('W', 'Hi, I want to borrow this book, but the system says I have an overdue book.'),
                  ('M', 'Let me check. Yes, a travel guide was due last Friday. You can return it and then borrow this one.'),
                  ('W', "I see. I'll bring it back tomorrow morning.")],
     [('Where most likely are the speakers?', ['At a library.', 'At a travel agency.', 'At a bookstore.', 'At a station.'], 'A'),
      ('What kind of book is overdue?', ['A cookbook.', 'A novel.', 'A travel guide.', 'A dictionary.'], 'C'),
      ('When will the woman return the book?', ['Tonight.', 'Tomorrow morning.', 'Next Friday.', 'Next week.'], 'B')]),
    ('週末のイベント', [('M', "Are you going to the music festival in the park this weekend?"),
                    ('W', "I'd love to, but I have to work on Saturday. Is it on Sunday too?"),
                    ('M', "Yes, it runs both days. Let's go together on Sunday afternoon.")],
     [('What are the speakers discussing?', ['A sports game.', 'A music festival.', 'A work schedule.', 'A new park.'], 'B'),
      ('Why can the woman not go on Saturday?', ['She has to work.', 'She is traveling.', 'She is sick.', 'She has a class.'], 'A'),
      ('When will the speakers probably go?', ['Saturday morning.', 'Saturday evening.', 'Sunday afternoon.', 'Next weekend.'], 'C')]),
]
P4 = [  # 説明文: (見出し, 本文, [(問い, A-D, 正解)])
    ('駅のアナウンス', "Attention, passengers. The ten fifteen express train to Kyoto will depart from platform five instead of platform two. "
                  "We apologize for the inconvenience. Please check the screens for the latest information.",
     [('What has changed?', ['The departure time.', 'The platform.', 'The destination.', 'The ticket price.'], 'B'),
      ('What are listeners asked to do?', ['Buy a new ticket.', 'Wait in line.', 'Check the screens.', 'Call the station.'], 'C')]),
    ('店内放送', "Good afternoon, shoppers. Today only, all winter coats are thirty percent off. "
             "Visit the second floor to see our new collection. The store will close at eight tonight.",
     [('What is on sale?', ['Winter coats.', 'Shoes.', 'Kitchen goods.', 'Books.'], 'A'),
      ('What time does the store close?', ['At six.', 'At seven.', 'At eight.', 'At nine.'], 'C')]),
    ('留守番電話', "Hi, this is Sarah from the dental clinic. I'm calling to remind you of your appointment tomorrow at ten a.m. "
              "If you need to change the time, please call us back before five today.",
     [('Why is the speaker calling?', ['To cancel a meeting.', 'To remind about an appointment.', 'To offer a job.', 'To sell a product.'], 'B'),
      ('What should the listener do to change the time?', ['Visit the clinic.', 'Send an email.', 'Call back before five.', 'Wait until tomorrow.'], 'C')]),
    ('ツアーガイド', "Welcome to the city museum tour. We will start with the history section and then move to the art gallery. "
               "The tour takes about one hour. Please do not take photos inside the gallery.",
     [('Where does the tour start?', ['In the art gallery.', 'In the history section.', 'At the gift shop.', 'At the cafe.'], 'B'),
      ('What are listeners asked not to do?', ['Eat food.', 'Talk loudly.', 'Take photos in the gallery.', 'Touch the walls.'], 'C')]),
]

# ---------- 音声 ----------
tmp = tempfile.mkdtemp()
segs, clock, at = [], 0.0, {}
VO = {'N': 'kal', 'W': 'slt', 'M': 'rms'}

def dur(path):
    return float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]).decode().strip())

def say(text, who='N'):
    global clock
    i = len(segs)
    tf = os.path.join(tmp, f't{i}.txt'); open(tf, 'w').write(text)
    out = os.path.join(tmp, f's{i}.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', f'flite=textfile={tf}:voice={VO[who]}',
                    '-ar', '16000', '-ac', '1', out], check=True)
    segs.append(out); clock += dur(out)

def pause(sec):
    global clock
    i = len(segs)
    out = os.path.join(tmp, f's{i}.wav')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', str(sec), out], check=True)
    segs.append(out); clock += sec

say('English listening practice test. Sample.'); pause(1.5)
say('Part one. For each question, look at the picture in your test book. You will hear four statements. Choose the one that best describes the picture.'); pause(1.5)
for i, (_, _, ch, _) in enumerate(P1):
    n = i + 1; at[n] = clock
    say(f'Number {n}. Look at the picture marked number {n} in your test book.'); pause(0.8)
    for L, s in zip('ABCD', ch):
        say(f'{L}. {s}', 'W' if n % 2 else 'M'); pause(0.5)
    pause(4)
say('Part two. You will hear a question or statement and three responses. Choose the best response.'); pause(1.5)
for i, (_, q, ch, _) in enumerate(P2):
    n = 7 + i; at[n] = clock
    say(f'Number {n}.'); pause(0.4)
    say(q, 'M' if n % 2 else 'W'); pause(0.6)
    for L, s in zip('ABC', ch):
        say(f'{L}. {s}', 'W' if n % 2 else 'M'); pause(0.4)
    pause(3.5)
say('Part three. You will hear some conversations between two people. Answer the three questions about each conversation.'); pause(1.5)
for c, (_, lines, qs) in enumerate(P3):
    n0 = 21 + c * 3
    for k in range(3): at[n0 + k] = clock
    say(f'Questions {n0} through {n0 + 2} refer to the following conversation.'); pause(0.8)
    for who, line in lines:
        say(line, who); pause(0.4)
    pause(1)
    for k, (q, _, _) in enumerate(qs):
        say(f'Number {n0 + k}. {q}'); pause(5)
say('Part four. You will hear some short talks. Answer the two questions about each talk.'); pause(1.5)
for t, (_, text, qs) in enumerate(P4):
    n0 = 33 + t * 2
    for k in range(2): at[n0 + k] = clock
    say(f'Questions {n0} and {n0 + 1} refer to the following talk.'); pause(0.8)
    say(text, 'W' if t % 2 else 'M'); pause(1)
    for k, (q, _, _) in enumerate(qs):
        say(f'Number {n0 + k}. {q}'); pause(5)
say('This is the end of the listening test.')

lst = os.path.join(tmp, 'list.txt')
open(lst, 'w').write(''.join(f"file '{s}'\n" for s in segs))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-ac', '1', '-ar', '22050',
                '-c:a', 'libmp3lame', '-b:a', '40k', os.path.join(OUT, 'listening.mp3')], check=True)

# ---------- 問題PDF ----------
def head(c, title, sub=''):
    c.setFont('Helvetica-Bold', 16); c.drawString(50, H - 60, title)
    if sub: c.setFont('Helvetica', 10); c.drawString(50, H - 78, sub)
    c.setLineWidth(0.6); c.line(50, H - 88, W - 50, H - 88)

def wrap(c, x, y, text, font='Helvetica', size=10.5, width=480, lead=14):
    c.setFont(font, size)
    line = ''
    for w in text.split():
        t = (line + ' ' + w).strip()
        if c.stringWidth(t, font, size) > width: c.drawString(x, y, line); y -= lead; line = w
        else: line = t
    if line: c.drawString(x, y, line); y -= lead
    return y

def picture(c, kind, x, y, w, h):
    c.setLineWidth(1.2); c.rect(x, y, w, h)
    cx = x + w / 2
    if kind == 'laptop':
        c.line(x + 20, y + 40, x + w - 20, y + 40)  # 机
        c.rect(cx - 60, y + 40, 90, 6, fill=0); c.rect(cx - 55, y + 46, 80, 55)  # パソコン
        c.rect(cx + 50, y + 40, 22, 28); c.arc(cx + 68, y + 46, cx + 84, y + 62)  # カップ
    elif kind == 'bike':
        c.circle(cx - 40, y + 45, 22); c.circle(cx + 30, y + 45, 22)
        c.line(cx - 40, y + 45, cx - 5, y + 80); c.line(cx - 5, y + 80, cx + 30, y + 45); c.line(cx - 5, y + 80, cx + 20, y + 85)
        c.rect(cx + 75, y + 20, 14, 70); c.circle(cx + 82, y + 115, 32)  # 木
    elif kind == 'boxes':
        c.rect(cx + 40, y + 20, 60, 120)  # ドア
        for i, (bx, by) in enumerate([(cx - 90, y + 20), (cx - 40, y + 20), (cx - 65, y + 60)]): c.rect(bx, by, 45, 40)
    elif kind == 'clock':
        c.roundRect(cx - 90, y + 20, 180, 45, 10); c.rect(cx - 90, y + 65, 180, 20)  # ソファ
        c.circle(cx, y + 125, 22); c.line(cx, y + 125, cx, y + 140); c.line(cx, y + 125, cx + 12, y + 125)
    elif kind == 'beach':
        c.line(x + 10, y + 40, x + w - 10, y + 40)
        c.line(cx, y + 40, cx, y + 120); c.arc(cx - 60, y + 90, cx + 60, y + 150, 0, 180); c.line(cx - 60, y + 120, cx + 60, y + 120)
        c.circle(x + w - 40, y + h - 30, 14)
    elif kind == 'bus':
        c.roundRect(cx - 100, y + 30, 150, 70, 8)
        for i in range(4): c.rect(cx - 90 + i * 35, y + 65, 25, 22)
        c.circle(cx - 70, y + 30, 10); c.circle(cx + 20, y + 30, 10)
        c.line(cx + 85, y + 20, cx + 85, y + 120); c.circle(cx + 85, y + 130, 12)  # 標識

q = canvas.Canvas(os.path.join(OUT, 'listening-q.pdf'), pagesize=A4)
q.setTitle('English Listening Practice Test (Sample)')
page, qpage = 1, {}
head(q, 'English Listening Practice Test', 'SAMPLE - original practice material')
y = wrap(q, 50, H - 130, 'This test has four parts and 40 questions. Listen to the audio and choose the best answer for each question. '
         'The audio is played only once. Time: about 15 minutes.', size=11.5, lead=17)
for t in ['Part 1  Photographs  (Questions 1-6)', 'Part 2  Question-Response  (Questions 7-20)', 'Part 3  Conversations  (Questions 21-32)', 'Part 4  Short Talks  (Questions 33-40)']:
    y -= 6; q.setFont('Helvetica', 12); q.drawString(70, y, t); y -= 14
q.showPage(); page += 1
for p in range(3):
    head(q, 'Part 1  Photographs', 'Choose the statement that best describes the picture.')
    for k in range(2):
        n = p * 2 + k + 1; qpage[n] = page
        top = H - 120 - k * 340
        q.setFont('Helvetica-Bold', 13); q.drawString(50, top, f'{n}.')
        picture(q, P1[n - 1][1], 80, top - 230, 400, 220)
        q.setFont('Helvetica', 11); q.drawString(80, top - 255, '(A)        (B)        (C)        (D)')
    q.showPage(); page += 1
head(q, 'Part 2  Question-Response', 'Mark your answer: (A), (B), or (C).')
y = H - 125
for i in range(14):
    n = 7 + i; qpage[n] = page
    q.setFont('Helvetica', 12); q.drawString(70, y, f'{n}.   Mark your answer.      (A)      (B)      (C)'); y -= 34
q.showPage(); page += 1
for half in range(2):
    head(q, 'Part 3  Conversations')
    y = H - 120
    for c in range(half * 2, half * 2 + 2):
        for k, (qs, ch, _) in enumerate(P3[c][2]):
            n = 21 + c * 3 + k; qpage[n] = page
            q.setFont('Helvetica-Bold', 11.5); q.drawString(50, y, f'{n}.  {qs}'); y -= 18
            for L, s in zip('ABCD', ch): q.setFont('Helvetica', 11); q.drawString(75, y, f'({L}) {s}'); y -= 15
            y -= 12
        y -= 10
    q.showPage(); page += 1
head(q, 'Part 4  Short Talks')
y = H - 120
for t in range(4):
    for k, (qs, ch, _) in enumerate(P4[t][2]):
        n = 33 + t * 2 + k; qpage[n] = page
        q.setFont('Helvetica-Bold', 11); q.drawString(50, y, f'{n}.  {qs}'); y -= 16
        for L, s in zip('ABCD', ch): q.setFont('Helvetica', 10.5); q.drawString(75, y, f'({L}) {s}'); y -= 13.5
        y -= 8
q.showPage(); q.save()

# ---------- 解答PDF（正解とスクリプト） ----------
a = canvas.Canvas(os.path.join(OUT, 'listening-a.pdf'), pagesize=A4)
a.setTitle('Answer Key and Scripts (Sample)')
apage, page = {}, 1
head(a, 'Answer Key and Scripts', 'Part 1  Photographs')
y = H - 120
for i, (_, _, ch, ans) in enumerate(P1):
    n = i + 1; apage[n] = page
    a.setFont('Helvetica-Bold', 11.5); a.drawString(50, y, f'{n}.  Answer: ({ans})'); y -= 16
    for L, s in zip('ABCD', ch): a.setFont('Helvetica-Bold' if L == ans else 'Helvetica', 10.5); a.drawString(75, y, f'({L}) {s}'); y -= 13.5
    y -= 10
a.showPage(); page += 1
head(a, 'Answer Key and Scripts', 'Part 2  Question-Response')
y = H - 120
for i, (_, qs, ch, ans) in enumerate(P2):
    n = 7 + i; apage[n] = page
    a.setFont('Helvetica-Bold', 10.5); a.drawString(50, y, f'{n}.  ({ans})   {qs}'); y -= 13.5
    a.setFont('Helvetica', 10); a.drawString(75, y, '   '.join(f'({L}) {s}' for L, s in zip('ABC', ch))[:110]); y -= 20
a.showPage(); page += 1
for half in range(2):
    head(a, 'Answer Key and Scripts', 'Part 3  Conversations')
    y = H - 120
    for c in range(half * 2, half * 2 + 2):
        n0 = 21 + c * 3
        a.setFont('Helvetica-Bold', 11.5); a.drawString(50, y, f'Questions {n0}-{n0 + 2}'); y -= 17
        for who, line in P3[c][1]:
            y = wrap(a, 70, y, f'{"Woman" if who == "W" else "Man"}: {line}', width=460)
        y -= 4
        for k, (qs, ch, ans) in enumerate(P3[c][2]):
            apage[n0 + k] = page
            a.setFont('Helvetica-Bold', 10.5); a.drawString(70, y, f'{n0 + k}.  ({ans})  {dict(zip("ABCD", ch))[ans]}'); y -= 15
        y -= 18
    a.showPage(); page += 1
head(a, 'Answer Key and Scripts', 'Part 4  Short Talks')
y = H - 120
for t in range(4):
    n0 = 33 + t * 2
    a.setFont('Helvetica-Bold', 11.5); a.drawString(50, y, f'Questions {n0}-{n0 + 1}'); y -= 17
    y = wrap(a, 70, y, P4[t][1], width=460); y -= 4
    for k, (qs, ch, ans) in enumerate(P4[t][2]):
        apage[n0 + k] = page
        a.setFont('Helvetica-Bold', 10.5); a.drawString(70, y, f'{n0 + k}.  ({ans})  {dict(zip("ABCD", ch))[ans]}'); y -= 15
    y -= 16
a.showPage(); a.save()

# ---------- アプリに入れる情報 ----------
titles = {}
for i, x in enumerate(P1): titles[i + 1] = '写真: ' + x[0]
for i, x in enumerate(P2): titles[7 + i] = '応答: ' + x[0]
for c, x in enumerate(P3):
    for k in range(3): titles[21 + c * 3 + k] = f'会話: {x[0]}（{k + 1}）'
for t, x in enumerate(P4):
    for k in range(2): titles[33 + t * 2 + k] = f'説明文: {x[0]}（{k + 1}）'
info = {str(n): {'title': titles[n], 'page': qpage[n], 'apage': apage[n], 'at': int(at[n])} for n in range(1, 41)}
json.dump({'questions': info, 'seconds': int(clock)}, open(os.path.join(OUT, 'listening.json'), 'w'), ensure_ascii=False, indent=0)
print('seconds', int(clock), 'qpages', max(qpage.values()), 'apages', page)
