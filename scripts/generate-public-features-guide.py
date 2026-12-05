from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, PageBreak, Table, TableStyle,
    KeepTogether, HRFlowable
)
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase import pdfmetrics
from pathlib import Path

OUT = Path('output/pdf/ECFA_Public_Website_Features_Guide.pdf')
OUT.parent.mkdir(parents=True, exist_ok=True)

BRASS = colors.HexColor('#B59025')
INK = colors.HexColor('#131F29')
MUTED = colors.HexColor('#66727B')
PALE = colors.HexColor('#F3F5F6')
LINE = colors.HexColor('#D9DEE2')
GREEN = colors.HexColor('#1B6E3C')

font_regular = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
font_bold = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
pdfmetrics.registerFont(TTFont('DejaVu', font_regular))
pdfmetrics.registerFont(TTFont('DejaVu-Bold', font_bold))

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='CoverTitle', fontName='DejaVu-Bold', fontSize=26, leading=31, textColor=colors.white, alignment=TA_LEFT, spaceAfter=10))
styles.add(ParagraphStyle(name='CoverSub', fontName='DejaVu', fontSize=12, leading=18, textColor=colors.white))
styles.add(ParagraphStyle(name='H1x', fontName='DejaVu-Bold', fontSize=20, leading=25, textColor=INK, spaceAfter=8))
styles.add(ParagraphStyle(name='H2x', fontName='DejaVu-Bold', fontSize=13, leading=17, textColor=BRASS, spaceBefore=8, spaceAfter=5))
styles.add(ParagraphStyle(name='Bodyx', fontName='DejaVu', fontSize=9.2, leading=14, textColor=INK, spaceAfter=7))
styles.add(ParagraphStyle(name='Smallx', fontName='DejaVu', fontSize=7.8, leading=11, textColor=MUTED))
styles.add(ParagraphStyle(name='CardTitle', fontName='DejaVu-Bold', fontSize=10.5, leading=14, textColor=INK, spaceAfter=3))
styles.add(ParagraphStyle(name='CardBody', fontName='DejaVu', fontSize=8.4, leading=12.5, textColor=MUTED))
styles.add(ParagraphStyle(name='Number', fontName='DejaVu-Bold', fontSize=16, leading=18, textColor=BRASS, alignment=TA_CENTER))

def p(text, style='Bodyx'):
    return Paragraph(text, styles[style])

def header_footer(canvas, doc):
    canvas.saveState()
    w, h = A4
    canvas.setFillColor(BRASS)
    canvas.rect(0, h - 13*mm, w, 13*mm, fill=1, stroke=0)
    canvas.setFont('DejaVu-Bold', 8)
    canvas.setFillColor(colors.white)
    canvas.drawString(18*mm, h - 8.3*mm, 'EDINBURGH CHURCHES FOOTBALL ASSOCIATION')
    canvas.setStrokeColor(LINE)
    canvas.line(18*mm, 15*mm, w-18*mm, 15*mm)
    canvas.setFillColor(MUTED)
    canvas.setFont('DejaVu', 7.5)
    canvas.drawString(18*mm, 9.5*mm, 'Public website features guide | ecfa-website.vercel.app')
    canvas.drawRightString(w-18*mm, 9.5*mm, f'Page {doc.page}')
    canvas.restoreState()

def section_title(title, intro=None):
    block = [p(title, 'H1x'), HRFlowable(width='100%', thickness=2, color=BRASS, spaceAfter=10)]
    if intro:
        block.append(p(intro))
    return block

def feature_card(title, body):
    return Table([[p(title, 'CardTitle')], [p(body, 'CardBody')]], colWidths=[82*mm], style=TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), PALE),
        ('BOX', (0,0), (-1,-1), 0.7, LINE),
        ('LINEBELOW', (0,0), (-1,0), 1.5, BRASS),
        ('LEFTPADDING', (0,0), (-1,-1), 9), ('RIGHTPADDING', (0,0), (-1,-1), 9),
        ('TOPPADDING', (0,0), (-1,-1), 8), ('BOTTOMPADDING', (0,0), (-1,-1), 8),
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
    ]))

def card_grid(cards):
    rows = []
    for i in range(0, len(cards), 2):
        left = feature_card(*cards[i])
        right = feature_card(*cards[i+1]) if i+1 < len(cards) else ''
        rows.append([left, right])
    return Table(rows, colWidths=[85*mm, 85*mm], hAlign='LEFT', style=TableStyle([
        ('VALIGN', (0,0), (-1,-1), 'TOP'),
        ('LEFTPADDING', (0,0), (-1,-1), 0), ('RIGHTPADDING', (0,0), (-1,-1), 3),
        ('TOPPADDING', (0,0), (-1,-1), 4), ('BOTTOMPADDING', (0,0), (-1,-1), 4),
    ]))

story = []

# Cover
cover = Table([[p('ECFA WEBSITE', 'CoverSub')], [p('Public Features Guide', 'CoverTitle')],
               [p('A practical guide to fixtures, results, news, competitions, teams, players, referees, records, downloads and ways to contact the league.', 'CoverSub')]],
              colWidths=[174*mm], rowHeights=[16*mm, 34*mm, 37*mm], style=TableStyle([
                  ('BACKGROUND', (0,0), (-1,-1), INK),
                  ('LINEABOVE', (0,0), (-1,0), 6, BRASS),
                  ('LEFTPADDING', (0,0), (-1,-1), 17), ('RIGHTPADDING', (0,0), (-1,-1), 17),
                  ('TOPPADDING', (0,0), (-1,-1), 10), ('BOTTOMPADDING', (0,0), (-1,-1), 10),
                  ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
              ]))
story += [Spacer(1, 35*mm), cover, Spacer(1, 18*mm)]
story.append(Table([[p('WEBSITE', 'Smallx'), p('https://ecfa-website.vercel.app', 'CardTitle')],
                    [p('GUIDE UPDATED', 'Smallx'), p('8 November 2026', 'CardTitle')]],
                   colWidths=[35*mm, 125*mm], style=TableStyle([
                       ('BOX', (0,0), (-1,-1), 0.7, LINE), ('INNERGRID', (0,0), (-1,-1), 0.5, LINE),
                       ('BACKGROUND', (0,0), (0,-1), PALE), ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
                       ('LEFTPADDING', (0,0), (-1,-1), 9), ('RIGHTPADDING', (0,0), (-1,-1), 9),
                       ('TOPPADDING', (0,0), (-1,-1), 8), ('BOTTOMPADDING', (0,0), (-1,-1), 8),
                   ])))
story.append(PageBreak())

# Getting started + match hub
story += section_title('1. Getting around the website', 'The website is designed for phones, tablets and computers. The main navigation bar scrolls horizontally on smaller screens, so every section remains available without crowding the display.')
story.append(card_grid([
    ('Match Hub', 'The front page for fixtures and results, organised by match date. The Latest News shortcut beside the heading opens the news section.'),
    ('ECFA Weekly', 'Read the dated weekly newspaper: results, full league table, season statistics, scorers, team form, a public referee profile, upcoming fixtures and association news. Share an edition to WhatsApp or print and save it as a PDF. Older editions stay frozen in the weekly archive.'),
    ('News', 'Read published ECFA stories with dates, pictures and links to related articles. The most recently published story appears first.'),
    ('Competitions', 'League tables, cup structures, fixtures, results and competition detail.'),
    ('Goalscorers', 'All goals, League and Cup views with season history and player links.'),
    ('Stats', 'Current-season team goals, clean sheets, wins and streak records across all competitions, League or Cup.'),
    ('Honours and History', 'Past winners, team honours and previous-season records.'),
    ('Teams and Referees', 'Explore clubs, player records and referee profiles. Referees has its own main navigation tab.'),
    ('Downloads and Search', 'Export public data or search names, teams, competitions and pages.'),
    ('Christmas at ECFA', 'The Christmas theme automatically runs from 1 to 28 December 2026: green header, snow, snowflake edging and a Grinch chasing Santa every 20 seconds. Ten rotating jokes use leading scorers and highest-scoring teams. The button beneath the sleigh, &quot;I&#8217;m a Scrooge - get rid of this&quot;, hides the chase and remembers your choice on this browser. Use Bring Santa back in the festive header to restore it. Pause effects hides all animations for your visit; reduced-motion preferences stop them automatically. The theme is paused until December and ends at midnight UK time on 29 December.'),
]))
story += [Spacer(1, 8), p('<b>Tip:</b> Swipe the top navigation left or right to reveal additional sections. Navigation scrolls independently so the page stays within the screen. Public pages use consistent compact spacing, with narrower reading and contact layouts.', 'Bodyx')]
story.append(PageBreak())
story += [Spacer(1, 7)] + section_title('2. Match Hub', 'The Match Hub brings the main matchday information together in one place.')
story.append(card_grid([
    ('Weekend roundup', 'A compact Weekend Roundup shortcut on Match Hub opens its dedicated page. Choose a Saturday-Sunday weekend to see all results and the ECFA Appin Sports League table as it stood after that Sunday. The one-page PNG includes results, the full league table, goals, wins, draws, clean sheets, top-scoring teams and recorded cards. Top scorers this weekend shows up to five names; long lists of single-goal scorers are grouped into a count, with all names expandable online. View the graphic, share through the device share sheet or download PNG. Midweek fixtures are excluded from weekend totals, but all league games up to the selected Sunday count towards the league table. Late scorers and cards refresh every minute while the page is visible and on return; figures are recorded so far.'),
    ('Browse by date', 'Move between available matchdays to see a particular weekend. Back from a match restores the date you were viewing. Opening Match Hub through the site navigation starts at the upcoming games.'),
    ('Grass pitch playability', 'Compact Edinburgh Leisure status badges appear beside matched grass fixtures and on match pages, with one shared colour key. Newcraighall follows Gyle status under league policy and is labelled accordingly. Shared fixture graphics also include statuses, one key and the update date. Friday reports cover Friday-Sunday only; old reports await an update. 3G venues are excluded.'),
    ('Upcoming fixtures', 'See the competition, home and away teams, badges, kick-off time, venue and appointed referee when available. Assigned Assistant 1 and Assistant 2 appear underneath, with links to their profiles.'),
    ('Results and scores', 'Completed games show the score and link to an individual match page.'),
    ('Match details', 'Follow club names, scores, competitions, scorers, venues and referees into their recorded history. Match previews link to previous meetings. Back restores your selections and position. Venue history supports season filters from 2025/26.'),
    ('Awarded results after a withdrawal', 'Administrative 3–0 awards remain included in league and cup standings, but are hidden from public match lists, recent form and match details. Completed matches remain visible. See News for the withdrawal announcement.'),
    ('Current standings', 'A league-table snapshot provides a quick view of team positions, performance and recent five-game form, with a shareable table graphic.'),
    ('Competitions this week', 'Compact links below the matchday fixtures open each competition with games scheduled in the selected Monday-to-Sunday week, where you can browse its tables, fixtures and results.'),
    ('Weekend context', 'The front page prioritises upcoming games or recent results depending on the day. On Knockout Cup quarter-final dates, a winner path tree appears below the usual fixtures and results.'),
]))
story.append(PageBreak())

story += section_title('On This Day and Matchday Graphics', 'Two compact shortcuts at the top of Match Hub open these public features.')
story.append(card_grid([
    ('On This Day', 'Rediscover recorded matches on this calendar date in previous years, across current and historic seasons. A featured match and other results link to match details, teams and competition history.'),
    ('Explore another date', 'Choose a date or return to Today. When there are no exact-date results, the page clearly switches to This week in ECFA history, using matches within three days of the selected date.'),
    ('Create a match graphic', 'Weekend fixture graphics lets you select a weekend, prepare all individual match images and share them together on supported devices. Individual previews and downloads are also available. Create one image of all weekend matches provides a single branded graphic covering Saturday and Sunday across all competitions; larger weekends use a taller image. Individual Matchday Graphics lists only scheduled games in the next seven days, including today, searchable by team, date or competition. Above upcoming fixtures on Match Hub, Share fixtures graphic creates a branded image for the selected matchday with badges, kick-off times, venues and referees. Open a game and choose Share match graphic to preview a square or story image. Club badges are shown in full, with match details below the teams on phones. Administrators can also open the graphic from a saved fixture.'),
    ('Weekend results and league table', 'In Matchday Graphics, select a weekend to see both Weekend results and the League table after this weekend together. Toggle Include scorers on results to add recorded goalscorers. Share both graphics sends the displayed results image and table together on supported devices. The default is the previous completed Saturday and Sunday. Table snapshots use currently recorded results through that Sunday, excluding later matches. These round-ups cover the current season; large result lists are split across multiple images.'),
    ('Share into your chats', 'Choose square or story size. Graphics show ECFA branding, team badges, published sponsors, and fixture details, appointed referee, last-five form (green W, amber D, red L; most recent on the right), or recorded full-time scores and scorers. Form uses completed matches across competitions before the fixture date. Share image opens supported device sharing; Download image and Copy match link are also available. Unavailable badges use initials.'),
]))
story.append(PageBreak())

# Competitions and stats
story += section_title('3. Competitions, tables and cups', 'Competition pages separate the league and cup tournaments while keeping their fixtures and progress easy to follow.')
story.append(card_grid([
    ('League standings', 'View played, won, drawn, lost, goals for, goals against, goal difference, points and colour-coded last-five form (W/D/L). Share the current league table as a branded graphic.'),
    ('League fixtures and results', 'Open match details from a score or date; club and venue names open their histories. Table figures link to the supporting games, respecting competition, group, result and historical table date. Cup bracket ties open their matches.'),
    ('Cup progress', 'Cup slots are linked to the source match or group position. Winners advance automatically, including extra time and penalties. League Cup group qualifiers appear after the group finishes; ties on points and goal difference wait for confirmation of the further tiebreaks. Gold labels in Match Hub previews link to the relevant group, cup draw or league table.'),
    ('Competition switching', 'Use the competition links or selector to move between the Appin Sports League, ECFA Knockout Cup, ECFA League Cup and Brian Latto Cup.'),
]))
story += [Spacer(1, 10)] + section_title('4. Goalscorers and player information')
story.append(card_grid([
    ('Season scorer tables', 'Choose All goals, League or Cup and select a season. The mobile-friendly table shows name, team, league goals, cup goals and overall goals. Tap any heading to sort; tap again to reverse the order. Earlier seasons are recorded under League.'),
    ('All-time scorers', 'Combine every recorded ECFA season into an overall career goals table with competition totals. Expand Share goalscorers graphic to preview and share a branded top-20 overall scorers graphic with each player’s team name, club badge and sponsor logo; for an individual season, share its top 10. Graphic titles clearly state All Competitions, League Only or Cup Only. All-time graphics label the most recently recorded club(s); a missing badge uses club initials.'),
    ('Goalscorers sponsors', 'League-only scorers use the ECFA Appin Sports League name and Appin Sports logo alone, both on the page and shared graphic. All goals and Cup views show Game of Throwing Edinburgh and Escape Edinburgh.'),
    ('Player profiles', 'View a player’s current team, goals, yellow and red cards, and every recorded transfer, including moves without goals or appearances. Dated squad history retains additions and removals. Website record dates are labelled separately from confirmed transfer dates; unknown joining dates stay unknown. Club names open their team pages.'),
    ('Scoring history', 'Goals are totalled by season and the club represented in each match. Transferring a player keeps previous goals and cards with their original clubs.'),
    ('Match-linked goals', 'Player scoring history links to recorded matches from 2025/26 onwards, including players outside current squads. Follow team names, season totals and goals by opponent into further history. Earlier totals do not infer match links.'),
    ('Player performance packs', 'Downloads > Player packs offers a full view-only report as well as PDF and Word downloads. Choose a player and season or combine all seasons. Modern cards and charts show recorded goals, shared scorer rank, season trends, club totals, favourite opponents, competitions, home and away, braces, hat-tricks and a match journal. Historical totals and fixture-linked analysis have separate coverage notes; scoring matches are not appearances.'),
    ('Name search', 'Find current players and historical scorers using full or partial names.'),
]))
story += [Spacer(1, 10)] + section_title('5. Teams')
story.append(card_grid([
    ('Live Team Hub', 'Open Teams and choose a club. Overview includes current-season league rank, form, goals, clean sheets, next-match comparisons, talking points, a league points chart, leading scorers, home and away win rates, unbeaten runs, season records and comparison after the same number of league games last season. Missing historical coverage is labelled. The compact phone layout keeps key stats together. Tap Compare form &amp; stats, comparison notes or Rivalries &amp; records to expand extra detail. Use Players, Fixtures and Records to explore more.'),
    ('Follow and share', 'Follow team saves one club on this browser and adds a shortcut on the Match Hub. Share this week’s team card creates a PNG with real season figures, recent form, next opponent and a talking point; compatible phones offer native sharing, otherwise the image downloads.'),
    ('Team overview', 'Browse the current-team badge links or use Select a team to choose a current league club or a previous team. Contrasting headings separate current and previous teams. Former clubs are marked as no longer in the league and open their historical records.'),
    ('Team websites', 'Select a club to see up to five website or social links on its team profile. Links appear only for the selected club. Links are labelled Facebook, Instagram, X, Own Website or Other when available.'),
    ('Form and fixtures', 'See the next five fixtures with home or away, competition and venue. Upcoming lists show these details too and default to the Appin Sports League. Choose another competition or all, filter by month or date, and share the list as a picture.'),
    ('Results by season', 'Switch between the current campaign and available historical seasons. The team page’s recent results mark the club as home or away and show the recorded venue.'),
    ('Team scorers and honours', 'See season-by-season scoring totals, with opponents, goals and match links from 2025/26 onwards. Use View final on a cup honour to open its recorded final, including on former team profiles. After viewing a match, Back restores the selected team, filters and place on the page.'),
    ('Head-to-head comparisons', 'Filter by season and sort each column. Opponent names open club history; played, win, draw, loss and goal figures open the supporting matches. Statistics and streak figures also link to recorded games.'),
]))

# Records/referees
story += section_title('6. Honours and historical records')
story.append(card_grid([
    ('Major honours', 'Current and former winners link to club history, recorded cup honours link to finals, and season labels open the archive. A season-by-season grid records winners of the League, League Cup, Knockout Cup and Brian Latto Cup. Cup final results below the honours tables can be filtered by season, competition and team.'),
    ('All-time honours table', 'Compare clubs by competition wins and total major honours.'),
    ('Historical seasons', 'Open a season and switch between League table, Competitions and Scorers. Table history lets you select a recorded match date, including 2025/26; the official final table remains the default where held. Archived tables use the current-table layout with club badges where available and the same position, played, won, drawn, lost, goals for, goals against, goal difference and points columns. Earlier tables are calculated from recorded results and exclude historical points adjustments. Compact competition rows open their match history, with an option to view all season results. Select a result score to open the recorded match details, including match-linked scorers for 2025/26. Filter each season’s fixtures by the teams recorded in that season, including clubs no longer active.'),
    ('Linked team records', 'Team names in honours and historical areas link back to current team pages when a match is available.'),
]))
story += [Spacer(1, 10)] + section_title('7. Referee information', 'The referee section links match officials to their recorded appointments and fixture history.')
story.append(card_grid([
    ('Officials directory', 'Open Referees in the main navigation. Select a referee’s name or photo to view their profile and recorded games. Assistant links on fixtures open the same profiles, with contact details available to signed-in managers.'),
    ('Games officiated', 'Review matches, dates, teams, scores, competitions and venues.'),
    ('Venue and team breakdowns', 'Open clubs and venues from referee breakdowns. Select an appointment count to review that official’s matching games for the selected season, then open match details.'),
    ('About the referee', 'Profiles have space for a photograph, an introduction and SurveyMonkey questions and answers added by the league.'),
    ('Season selection', 'Choose the current season, last season or all available seasons.'),
    ('Private referee login', 'Use Referee login in the page footer, alongside Admin and Manager sign in. Referees sign in with the league portal code to view all referees’ yellow and red card totals, averages, player and team breakdowns and match details from last season onwards where records are available. Card summaries require login.'),
]))
story += [Spacer(1, 9), p('<b>Privacy:</b> The referee portal is restricted. Referee card averages and player/team card breakdowns are not shown publicly; only authorised users should be given access.')]
story += [PageBreak()] + section_title('8. Sponsors')
story.append(p('The sponsors page groups sponsors beneath the competitions they support. Each entry includes a short summary, an optional logo badge, a link to the sponsor’s website and a direct route to the sponsored competition.'))

# downloads
story += section_title('9. Public downloads and reports', 'The Downloads area makes ECFA information reusable without requiring administrator access. Published league files can be viewed online, downloaded, or offered with both choices. Availability depends on the records held for each season.')
download_rows = [
    ['Download', 'What it contains', 'Formats'],
    ['Current-season scorers', 'Each scorer and their current-season goal total', 'CSV / Excel'],
    ['Historical scorers', 'Player, team, season and recorded goals', 'CSV / Excel'],
    ['Current fixtures and results', 'Dates, teams, scores, venues, referees and competition details', 'CSV / Excel'],
    ['Previous-season results', 'The available historical fixture and result archive', 'CSV / Excel'],
    ['Referee match statistics', 'Games, teams, venues and results; card summaries require login', 'CSV / Excel'],
    ['Team analysis packs', 'View or download phone-friendly portrait PDFs with team colours, larger text and visual analysis, by month, season to date, full season or after a chosen number of games. Choosing All with After X games compares the first X games of each season. Season dropdown: this season, last season (2025/26), or All to combine both seasons. Manager login required.', 'PDF / Manager login'],
    ['Player scoring report', 'Selected player, current team, fixture-linked goals and season totals', 'PDF / Word'],
    ['Private referee card dashboard', 'Code-protected card totals, averages and player, team and match breakdowns', 'Referee login'],
    ['Published league files', 'Handbooks, guides and other documents uploaded by ECFA administrators', 'View / Download'],
    ['Large public-data export', 'A broad collection of relevant public ECFA records', 'CSV / Excel'],
]
tbl = Table([[p(str(v), 'CardTitle' if i == 0 else 'CardBody') for v in row] for i,row in enumerate(download_rows)], colWidths=[45*mm, 91*mm, 32*mm], repeatRows=1)
tbl.setStyle(TableStyle([
    ('BACKGROUND', (0,0), (-1,0), INK), ('TEXTCOLOR', (0,0), (-1,0), colors.white),
    ('GRID', (0,0), (-1,-1), 0.5, LINE), ('VALIGN', (0,0), (-1,-1), 'TOP'),
    ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, PALE]),
    ('LEFTPADDING', (0,0), (-1,-1), 7), ('RIGHTPADDING', (0,0), (-1,-1), 7),
    ('TOPPADDING', (0,0), (-1,-1), 7), ('BOTTOMPADDING', (0,0), (-1,-1), 7),
]))
story += [tbl, Spacer(1, 10), p('<b>Using downloads:</b> Where available, select <b>View</b> to read a file without saving it to the device, or <b>Download</b> to keep a copy. CSV files suit data analysis and imports; Excel files open as formatted workbooks; PDF and Word reports are designed for viewing and sharing.')]
story += [Spacer(1, 8)] + section_title('10. Whole-site search')
story.append(card_grid([
    ('Partial-name searching', 'Enter part of a player, referee, team or manager name to receive matching results.'),
    ('Pages and competitions', 'Search also returns relevant website pages and competition links.'),
    ('Current and historical players', 'Current squad records and historical scorer records can both appear.'),
    ('Direct navigation', 'Each result links to the most relevant team, player, competition or statistics page.'),
]))
story.append(PageBreak())

# stats and contact
story += section_title('11. Website statistics')
story.append(card_grid([
    ('Overall page views', 'The public Web Stats page shows this week, the last 7, 30 and 90 days, the last year and all-time totals.'),
    ('Private detail', 'Detailed page, visit, download, report, sponsor-link click and search-result activity is available only in the admin area.'),
    ('Visitor privacy', 'A page view is not a unique visitor. Detailed visits are anonymous and do not identify individuals.'),
]))
story += [Spacer(1, 10)] + section_title('12. Contacting the ECFA')
story.append(card_grid([
    ('General query', 'Send a question with a name, message and either an email address or mobile number.'),
    ('Sponsorship enquiry', 'Contact the league about supporting ECFA competitions and activities.'),
    ('Apply to join the league', 'Read the registration criteria, confirm suitability and submit team, church, minister and mission information.'),
    ('Report an error', 'Tell the ECFA about incorrect information, a broken page or another website problem. Contact details are optional.'),
    ('Request a feature', 'Suggest an improvement or new website facility through the same reporting form.'),
    ('Attach supporting evidence', 'Add an image, PDF, text or Word file to help explain an enquiry or website problem without describing every detail.'),
    ('Confirmation', 'The website confirms when a message or application has been successfully submitted.'),
]))
story += [Spacer(1, 12)]
story.append(Table([[p('Privacy note', 'CardTitle'), p('Public pages display league information intended for general visitors. Private administration tools, contact messages and internal discipline-management functions require an authorised login and are not covered by this public guide.', 'CardBody')]], colWidths=[35*mm, 133*mm], style=TableStyle([
    ('BACKGROUND', (0,0), (-1,-1), PALE), ('BOX', (0,0), (-1,-1), 0.7, LINE),
    ('LINEBEFORE', (0,0), (0,-1), 4, BRASS), ('VALIGN', (0,0), (-1,-1), 'TOP'),
    ('LEFTPADDING', (0,0), (-1,-1), 9), ('RIGHTPADDING', (0,0), (-1,-1), 9),
    ('TOPPADDING', (0,0), (-1,-1), 9), ('BOTTOMPADDING', (0,0), (-1,-1), 9),
])))
story.append(PageBreak())

# quick start
story += section_title('13. Weekly Predictions', 'Weekend and midweek fixtures, with all voting times in UK time.')
story.append(card_grid([
    ('Watch a fictional match', 'Choose a fixture for a 3D match with moving players, passing, runs and defending. The close Broadcast camera follows the ball; switch to Behind goal, pause, resume, select Fast or use End game to jump to the final score. Badges, confirmed kits (Liberton purple), commentary and highlights accompany random fictional results. Published sponsor logos appear on pitchside boards. Assigned referees feature in fictional yellow and red card events; simulated cards do not affect official discipline records. Real records stay unchanged.'),
    ('Submit your scores', 'Voting opens Monday 5am. Weekend games close Friday 10pm; midweek games close 12 hours before kick-off. Submit all open games without an account. Entries are final and remembered in this browser. Cup picks cover 90 minutes.'),
    ('See community picks', 'Live home/draw/away percentages are visible only after submitting. After each deadline, final percentages replace entry boxes and become public. Future weeks open on Monday. Real results appear when recorded. This is an informal anonymous poll.'),
    ('Find the page', 'Use Predictions in the top navigation or Weekly Predictions on the Match Hub. Team names and match details link to their usual pages.'),
    ('Real player names, fictional highlights', 'Simulated scorers and assists appear beneath their team names on the scoreboard as goals happen. Real squad names also appear in fictional match commentary. Player names link to their profiles. The match is a fun simulation; its goals and assists are not official records. A fictional Man of the Match appears at full time, including when using End game.'),
]))
story.append(PageBreak())
story += section_title('Quick-start guide', 'Four common journeys for first-time visitors.')
steps = [
    ('1', 'Find this weekend’s games', 'Open Match Hub, select the relevant date and tap a fixture for more detail.'),
    ('2', 'Check a league position', 'Open Competitions, select the league and review the standings table.'),
    ('3', 'Look up a person', 'Open Search, type at least part of the player or referee name and select a result.'),
    ('4', 'Download information', 'Open Downloads, choose the required dataset or individual report and select a format.'),
]
for number,title,body in steps:
    story.append(Table([[p(number,'Number'), p(title,'CardTitle'), p(body,'CardBody')]], colWidths=[18*mm, 50*mm, 100*mm], style=TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), PALE), ('BOX', (0,0), (-1,-1), 0.7, LINE),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'), ('LEFTPADDING', (0,0), (-1,-1), 9),
        ('RIGHTPADDING', (0,0), (-1,-1), 9), ('TOPPADDING', (0,0), (-1,-1), 10), ('BOTTOMPADDING', (0,0), (-1,-1), 10),
    ])))
    story.append(Spacer(1, 6))

story += [Spacer(1, 8), HRFlowable(width='100%', thickness=2, color=BRASS, spaceAfter=12)]
story.append(p('<b>Edinburgh Churches Football Association</b>', 'H2x'))
story.append(p('Public website: <link href="https://ecfa-website.vercel.app" color="#B59025">https://ecfa-website.vercel.app</link>'))
story.append(p('For questions, sponsorship enquiries, new-team applications or website feedback, use the Contact Us section on the website.'))

doc = SimpleDocTemplate(str(OUT), pagesize=A4, rightMargin=18*mm, leftMargin=18*mm, topMargin=22*mm, bottomMargin=20*mm, title='ECFA Public Website Features Guide', author='Edinburgh Churches Football Association')
doc.build(story, onFirstPage=header_footer, onLaterPages=header_footer)
print(OUT.resolve())
