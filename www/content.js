/* 练习内容。要点格式：[中文说明, 关键词正则, 漏说时的追问]。改内容只改这个文件。 */
const LEVELS = { 1: '基础', 2: '中等', 3: '较难' };
const SENTS = [
[1,'The library closes at half past nine on weekdays.'],[1,'Could you spell your surname for me, please?'],[1,'The total cost is forty-five pounds, including breakfast.'],
[1,'You need to bring your passport and two recent photographs.'],[1,'The bus leaves from the stop opposite the post office.'],[1,'My phone number is double seven, four, nine, one, three.'],
[1,'The flat has two bedrooms and a small shared kitchen.'],[1,'We offer a ten per cent discount to full-time students.'],[1,'Please arrive fifteen minutes before your appointment.'],
[1,'The swimming pool is closed for repairs until the third of March.'],[1,'I would like to book a table for six people on Saturday evening.'],[1,'There is a car park behind the main building.'],
[1,'The deposit will be returned when you leave the apartment.'],[1,'She works as a receptionist at a dental clinic.'],[1,'Take the second turning on the left after the bridge.'],
[1,'The guided tour lasts about an hour and a half.'],[1,'You can pay by credit card or in cash.'],[1,'The nearest underground station is a five-minute walk away.'],
[2,'Visitors are advised to wear comfortable shoes and bring a waterproof jacket.'],[2,'The museum was originally built as a warehouse in the nineteenth century.'],[2,'Students should submit their assignments electronically by Friday afternoon.'],
[2,'The committee has not yet decided where the conference will be held.'],[2,'Although the course is demanding, most students find it rewarding.'],[2,'The new sports centre will be open to local residents as well as students.'],
[2,'If you miss more than two seminars, you must contact your tutor.'],[2,'The survey suggests that people prefer shopping in smaller local stores.'],[2,'Many of the volunteers have no previous experience of working with animals.'],
[2,'The lecture has been moved to the main hall because of the large number of students.'],[2,'You should back up your data before you update the software.'],[2,'The company provides free training for all new employees.'],
[2,'Public transport in the city has improved considerably over the last decade.'],[2,'The results were not as accurate as the researchers had expected.'],[2,'Make sure that you read the safety instructions before using the equipment.'],
[2,'The exhibition includes photographs, letters and a collection of early maps.'],[2,'Most of the accommodation is within walking distance of the campus.'],[2,'The team repeated the experiment under slightly different conditions.'],
[2,'Prices are likely to rise unless the supply of materials increases.'],[2,'It took them longer than expected to find a suitable location.'],[2,'The report recommends reducing the amount of packaging used by supermarkets.'],
[3,'The findings indicate a strong relationship between sleep quality and academic performance.'],[3,'Despite its limitations, the study offers valuable insight into how children acquire language.'],[3,'Coastal erosion has accelerated because natural barriers have gradually been removed.'],
[3,'The equipment must be calibrated regularly, otherwise the measurements will be unreliable.'],[3,'What the researchers failed to consider was the effect of temperature on the material.'],[3,'Not only did the policy reduce traffic, but it also encouraged people to walk more.'],
[3,'A substantial proportion of the funding was allocated to improving rural infrastructure.'],[3,'The species was thought to be extinct until it was rediscovered in a remote valley.'],[3,'Critics argue that the figures are misleading because the sample was too small.'],
[3,'Automation may eliminate certain repetitive jobs while creating demand for new skills.'],[3,'The theory remains controversial, largely because it is difficult to test in practice.'],[3,'Had the warning signs been recognised earlier, the damage could have been prevented.'],
[3,'Renewable energy is becoming increasingly competitive with conventional sources of power.'],[3,'The robot has to distinguish a genuine change in the surface from a measurement error.'],[3,'Consumers tend to underestimate the environmental cost of the products they throw away.'],
[3,'The architect was commissioned to design a building that would blend into the landscape.']
];

/* 场景图的描述要点；图本身在 scenes.js */
const PICS = [
{ id:'metro', t:'地铁站', q:'Describe what is happening in this metro station. Then say whether you enjoy travelling by metro.', pts:[
  ['说出地点','metro|subway|underground|station|platform','Where was this picture taken?'],['人物在做什么','\\b(wait|stand|queu|walk|hold|look|check|carry|enter|board|sit)\\w*','What are the people doing?'],
  ['列车或轨道','train|carriage|track|rail','Can you see a train?'],['闸机、线路图或时钟','barrier|gate|map|clock|sign|ticket|board','What objects can you see in the station?'],
  ['位置关系','\\b(on the (left|right)|in the (middle|background|foreground|centre|center)|next to|behind|in front of|beside|between|above)\\b','Where exactly are they in the picture?'],['自己的看法','\\bI (think|like|enjoy|prefer|usually|often|feel|find|don)|my opinion','Do you personally enjoy travelling by metro? Why?']],
  ref:'This picture shows a metro station. In the background, a train is standing at the platform. On the left, a woman with a suitcase is looking at the route map, while a man in the middle is checking his phone. Personally, I prefer the metro because it is punctual, although it can be crowded during rush hour.' },
{ id:'market', t:'超市', q:'Describe this supermarket scene. Then talk about how you usually shop for food.', pts:[
  ['说出地点','supermarket|shop|store|grocer','What place is this?'],['货架和商品','shelf|shelves|fruit|vegetable|apple|orange|carrot|milk|bottle|product|goods','What is being sold here?'],['顾客的动作','\\b(push|choose|choos|pick|pay|look|compare|hold|shop|buy)\\w*','What are the customers doing?'],
  ['收银','cashier|checkout|till|counter|scan','Who is working at the checkout?'],['位置关系','\\b(on the (left|right)|in the (middle|background|foreground|centre|center)|next to|behind|in front of|beside|between)\\b','Where are they standing?'],['自己的习惯','\\bI (usually|often|normally|prefer|buy|go|like|tend)|online','How do you usually buy food?']],
  ref:'The picture was taken in a supermarket. On the left, there is a display of fresh fruit and vegetables. A woman is pushing a trolley past the shelves, and on the right a cashier is scanning items at the checkout. I usually shop on weekday evenings because it is quieter.' },
{ id:'pharmacy', t:'药店', q:'Describe this pharmacy. Then talk about a time when you had to buy medicine.', pts:[
  ['说出地点','pharmacy|chemist|drugstore','What kind of shop is this?'],['药剂师','pharmacist|assistant|staff|white coat','Who is behind the counter?'],['顾客的状况','cough|sneez|cold|headache|ill|sick|unwell|customer|patient','Why might the customer be there?'],
  ['药品和货架','medicine|bottle|tablet|pill|shelf|shelves|box|cream','What can you see on the shelves?'],['处方或沟通','prescription|explain|advice|advise|ask|recommend|hand','What do you think they are talking about?'],['自己的经历','\\bI (had|went|bought|was|caught|felt|got)|last (year|month|winter|week)','Tell me about a time when you bought medicine.']],
  ref:'This is a pharmacy. A pharmacist in a white coat is standing behind the counter and explaining something to a customer, who seems to have a cold. The shelves behind her are full of bottles and boxes. Last winter I had a sore throat, so I went to a pharmacy and asked for advice.' },
{ id:'restaurant', t:'餐厅', q:'Describe this restaurant. Then explain what makes a good meal out for you.', pts:[
  ['说出地点','restaurant|cafe|café|dining','What place is this?'],['服务员','waiter|waitress|server|staff','Who is serving them?'],['顾客的动作','\\b(order|eat|drink|talk|chat|read|look|sit|enjoy|share)\\w*','What are the customers doing?'],
  ['桌上的东西','menu|plate|glass|table|food|dish|soup|candle|wine|drink','What is on the table?'],['气氛','relax|cosy|cozy|busy|quiet|warm|friendly|romantic|lively|comfortable','What is the atmosphere like?'],['自己的看法','\\bI (think|like|prefer|enjoy|usually|value|love)|for me|because','What matters most to you when you eat out?']],
  ref:'The picture shows a small restaurant. A couple are sitting at a table in the middle and looking at the menu, while a waiter is taking their order. The atmosphere seems relaxed and warm. For me, good company matters more than expensive food.' },
{ id:'security', t:'机场安检', q:'Describe this airport security area. Then say how you feel about security checks.', pts:[
  ['说出地点','airport|security|checkpoint','Where are these people?'],['安检设备','scanner|x-ray|belt|conveyor|machine|detector|gate','What equipment can you see?'],['旅客的动作','\\b(put|place|take|remov|walk|wait|queu|hold|go|carry)\\w*','What are the passengers doing?'],
  ['行李物品','bag|tray|laptop|luggage|suitcase|backpack|liquid|bottle','What are they putting in the trays?'],['安检员','officer|guard|staff|security','What is the officer doing?'],['自己的看法','\\bI (think|feel|believe|find|understand|don)|necessary|although|however','Do you think these checks are necessary?']],
  ref:'This is the security area at an airport. A passenger is placing her laptop in a tray on the conveyor belt, and an officer is standing next to the metal detector. Behind her, another traveller is waiting with a backpack. I find the queues tiring, but I think the checks are necessary.' },
{ id:'lecture', t:'课堂讲课', q:'Describe this lecture. Then explain what makes a lecture easy to follow.', pts:[
  ['说出地点','lecture|classroom|class|university|seminar','What kind of event is this?'],['讲课人的动作','\\b(point|explain|present|teach|give|stand|show|talk)\\w*','What is the lecturer doing?'],['屏幕内容','screen|slide|graph|chart|curve|line|board','What is shown on the screen?'],
  ['学生的动作','\\b(listen|take|taking|write|writing|raise|raising|ask|note)\\w*','What are the students doing?'],['位置关系','\\b(on the (left|right)|in the (middle|background|foreground|front|centre|center)|next to|behind|in front of|at the (front|back))\\b','Where is the lecturer standing?'],['自己的看法','\\bI (think|like|prefer|believe|find)|should|because|for example','What makes a lecture easy to follow?']],
  ref:'The picture shows a university lecture. At the front, the lecturer is pointing at a graph on the screen. Most of the students are taking notes, and one student on the right is raising her hand. I think a lecture is easy to follow when each idea comes with an example.' }
];

/* 听人物对话，再论述 */
const TALKS = [
{ t:'合租的噪音问题', who:['Anna','Ben'], lines:[[0,'Ben, can we talk about last night? The music was on until two in the morning.'],[1,'Sorry, was it that loud? I only had three friends over.'],[0,'I had an exam at nine today, and I hardly slept.'],[1,'I had no idea about the exam. You could have knocked on my door.'],[0,'I sent you a message, but you never replied.'],[1,'My phone was charging in the kitchen. Look, how about no music after eleven on weekdays?'],[0,'That would help. And could you tell me in advance when people are coming?'],[1,'Sure. I will put it on the calendar in the kitchen.']],
  q:'Explain what the problem was, how they solved it, and what you would have done.', pts:[['问题是什么','music|noise|loud|sleep','What was Anna complaining about?'],['为什么影响大','exam|test','Why was it especially bad that night?'],['沟通上的误会','message|phone|repl|knock|know','Why did Ben not stop the music?'],['达成的办法','eleven|11|weekday|calendar|advance|agree','What did they agree on?'],['自己的做法','\\bI (would|think|might|could|\'d)|if I (were|was)','What would you have done?']],
  ref:'Anna was upset because Ben played loud music until two, and she had an exam the next morning. She had sent him a message, but his phone was in the kitchen. They agreed on no music after eleven on weekdays and on using a calendar. If I were Anna, I would have knocked on his door straight away.' },
{ t:'小组作业分工', who:['Maya','Leo'], lines:[[0,'Leo, the presentation is on Thursday and your part is still empty.'],[1,'I know. My shifts at the cafe changed, so I lost two evenings.'],[0,'You should have told us on Monday. We could have moved things around.'],[1,'You are right. I was embarrassed. Could I do the introduction instead of the data section?'],[0,'Then someone has to do the data. I could take it, but you would need to make all the slides.'],[1,'Deal. I will send you a first version by tomorrow noon.'],[0,'Fine, but please send it even if it is not perfect.']],
  q:'Summarise the disagreement and the new plan. Is it a fair solution?', pts:[['矛盾是什么','empty|late|behind|not (finished|done|ready)|deadline|presentation','Why was Maya worried?'],['原因','shift|cafe|work|job|embarrass','Why had Leo not finished?'],['新的分工','introduction|slide|data|swap|exchange','Who does what now?'],['时间点','tomorrow|noon|thursday','When will Leo send his work?'],['判断是否公平并给理由','\\b(fair|unfair)|because|I (think|believe|agree)','Do you think this is fair? Why?']],
  ref:'Maya was worried because Leo had not finished his part and the presentation was on Thursday. He had lost two evenings to work and was too embarrassed to say so. Now Maya will do the data section, while Leo writes the introduction and makes all the slides. I think it is fair because the total work is similar.' },
{ t:'该不该买新电脑', who:['Sam','Rita'], lines:[[0,'My laptop takes ten minutes to start. I am thinking of buying a new one.'],[1,'Have you tried replacing the hard drive? That costs about sixty pounds.'],[0,'It is six years old, though. The battery is dying as well.'],[1,'A new battery is another forty. That is still much cheaper than eight hundred.'],[0,'True, but I need to run design software next term.'],[1,'Then check the software requirements first. If it cannot run them, repairing it is a waste of money.'],[0,'Good point. I will check tonight before I decide.']],
  q:'Compare the two options and give Sam your advice.', pts:[['电脑的毛病','slow|minutes|start|battery|old','What is wrong with the laptop?'],['维修方案与费用','repair|replac|hard drive|sixty|forty|hundred|cheaper','What would repairing it involve?'],['换新的理由','software|design|next term|new one|eight hundred','Why might he need a new one?'],['先做什么','check|requirement','What should he check first?'],['给出建议','\\b(should|suggest|recommend|advise|would)','What is your advice?']],
  ref:'Sam has an old laptop that is slow and has a weak battery. Repairing it would cost about a hundred pounds, which is far cheaper than a new one. However, he needs design software next term. I would advise him to check the requirements first and repair it only if it can run the software.' },
{ t:'实验室里的一次争论', who:['Dr Lee','Chen'], lines:[[0,'Chen, this curve looks very smooth. Are you sure the system followed the right edge?'],[1,'The signal was stable for the whole length, so I assumed it was correct.'],[0,'Stable does not mean correct. A scratch next to the joint can also give a stable signal.'],[1,'So I need something independent to compare it with?'],[0,'Exactly. Measure a few points by hand and compare them with the curve.'],[1,'And if they disagree, I should look at the raw images first.'],[0,'Yes. And report the failed cases as well, not only the good ones.']],
  q:'Explain the supervisor\'s concern and why an independent reference matters.', pts:[['导师担心什么','wrong|correct|right edge|mistake|scratch|sure','What was the supervisor worried about?'],['稳定不等于正确','stable|smooth|consistent','Why is a smooth curve not enough?'],['独立参照','independent|reference|by hand|manual|compare|measure','How can Chen check the result?'],['不一致时怎么办','raw|image|disagree|differ','What should he do if they disagree?'],['报告失败案例或自己的看法','fail|honest|report|I (think|believe|agree)','Why report failed cases?']],
  ref:'The supervisor was worried that the system had followed the wrong edge. A scratch can also give a stable signal, so a smooth curve does not prove the result is correct. Chen should measure some points by hand as an independent reference and look at the raw images if they disagree. Failed cases should be reported too.' }
];

/* 角色扮演：n 对方说的话，zh 你要完成的事，pts 必须说到的信息，m 参考说法 */
const TASKS = [
{ t:'菜市场买菜', role:'摊主', goal:'买 1 公斤土豆和 6 个番茄，问鱼新不新鲜，砍一点价再付款。', turns:[
  {n:'Good morning! What can I get you today?',zh:'要 1 公斤土豆和 6 个番茄',pts:[['土豆和重量','(kilo|kg|kilogram).*potato|potato.*(kilo|kg)','How many kilos of potatoes would you like?'],['番茄和数量','(six|6|half a dozen).*tomato|tomato.*(six|6)','How many tomatoes do you need?']],m:'Good morning! Could I have a kilo of potatoes and six tomatoes, please?'},
  {n:'Here you are. Would you like some fish? It is on offer.',zh:'问鱼新不新鲜、什么时候到的',pts:[['询问新鲜程度','fresh|when|today|this morning|caught','Sorry, what would you like to know about the fish?']],m:'It looks nice. Is it fresh? Did it come in this morning?'},
  {n:'Yes, it arrived at five this morning. That comes to twelve pounds altogether.',zh:'礼貌地问能不能便宜点',pts:[['询价或还价','discount|cheaper|less|lower|\\bten\\b|\\b10\\b|round|deal|bit expensive|off','Is that price all right for you?']],m:'That is a bit more than I expected. Could you do it for ten?'},
  {n:'All right, eleven pounds, since it is your first time here. Do you need a bag?',zh:'说要不要袋子，并说明怎么付款',pts:[['袋子','bag|\\bno,? thank','Do you need a bag?'],['付款方式','cash|card|phone|pay|contactless|here you are','And how would you like to pay?']],m:'No, thanks, I have my own bag. Can I pay by card?'}]},
{ t:'药店买药', role:'药剂师', goal:'说明喉咙痛、咳嗽两天；说明对青霉素过敏；问清用法。', turns:[
  {n:'Hello, how can I help you?',zh:'说明症状',pts:[['症状','throat|cough|fever|headache|cold','What symptoms do you have?']],m:'Hi. I have a sore throat and a cough. Could you recommend something?'},
  {n:'I see. How long have you had it, and do you have a temperature?',zh:'说清持续多久、有没有发烧',pts:[['持续时间','day|since|yesterday|week','How many days has it been?'],['是否发烧','temperature|fever|\\bno\\b|degrees','And have you had a fever?']],m:'It started two days ago. I don\'t have a temperature.'},
  {n:'Are you allergic to anything, or taking any other medicine?',zh:'说对青霉素过敏，没在吃别的药',pts:[['过敏','allerg|penicillin','Any allergies I should know about?'],['其他用药','not taking|no other|other medicine|any other|nothing else|not on any','Are you taking any other medicine?']],m:'I am allergic to penicillin, and I am not taking any other medicine.'},
  {n:'Then these tablets should be fine.',zh:'问一天吃几次、饭前还是饭后',pts:[['次数','how (often|many)|times|dose','Would you like to know how often to take them?'],['饭前饭后或副作用','before|after|meal|food|side effect|drowsy|empty stomach','Do you have any question about taking them with food?']],m:'How many times a day should I take them, and should I take them after meals?'},
  {n:'One tablet three times a day after meals. If it is not better in three days, see a doctor.',zh:'复述用法确认，并道谢',pts:[['复述用法','three times|after meal|one tablet|3 times','Could you repeat the instructions for me?'],['道谢','thank|cheers','Is there anything else?']],m:'So one tablet, three times a day, after meals. Thank you very much.'}]},
{ t:'买衣服并退换', role:'店员', goal:'退换上周买的外套：尺码小了，换大一号；没货就退款。', turns:[
  {n:'Hi there, are you looking for anything in particular?',zh:'说明想换上周买的外套',pts:[['来意','exchange|change|return|refund','Would you like to buy something or return something?'],['物品和时间','jacket|coat','Which item is it?']],m:'Hi. I bought this jacket here last week and I would like to exchange it.'},
  {n:'Of course. Is there anything wrong with it?',zh:'说明原因：太小、袖子短',pts:[['原因','small|tight|short|size|fit','What is the problem with it?']],m:'It is too small for me. The sleeves are a bit short.'},
  {n:'I see. Do you have the receipt, and what size do you need?',zh:'有小票，要大一号',pts:[['小票','receipt|here','Do you have the receipt with you?'],['尺码','large|medium|bigger|size|\\bL\\b|\\bXL\\b','And which size would you like?']],m:'Yes, here is the receipt. Could I have a large, please?'},
  {n:'I am afraid we only have large in dark green, not in blue.',zh:'不想要绿色，要求退款',pts:[['拒绝并说理由','not|don\'t|rather|prefer|green|suit','Would the green one be all right?'],['要求退款','refund|money back','So what would you like me to do?']],m:'Green doesn\'t really suit me. Could I get a refund instead?'},
  {n:'No problem. The money will be back on your card in three to five days.',zh:'确认到账方式，道谢',pts:[['确认或道谢','thank|great|card|days|fine|perfect','Is that all right for you?']],m:'Three to five days on the same card. That\'s fine, thank you.'}]},
{ t:'餐厅吃饭点单', role:'服务员', goal:'两人用餐，问推荐，说明不吃花生，点主菜和饮料，最后结账。', turns:[
  {n:'Good evening. Do you have a reservation?',zh:'没预订，两个人，想坐窗边',pts:[['人数','two|2|couple','How many people is it for?'],['座位要求或预订情况','reserv|book|window|quiet|table','Where would you like to sit?']],m:'No, we don\'t. A table for two by the window, please.'},
  {n:'Here is the menu. Are you ready to order, or do you need a few minutes?',zh:'请他推荐',pts:[['询问推荐','recommend|suggest|special|popular|best','Would you like a recommendation?']],m:'It all looks good. What would you recommend?'},
  {n:'The grilled salmon is very popular, and so is the chicken with peanut sauce.',zh:'说明不能吃花生，点三文鱼',pts:[['忌口','peanut|nut|allerg','Is there anything you cannot eat?'],['主菜','salmon|I\'ll have|I will have|I\'d like|could I have','So what would you like as a main course?']],m:'I am allergic to peanuts, so I\'ll have the grilled salmon, please.'},
  {n:'Good choice. Would you like rice or salad with that? And anything to drink?',zh:'选配菜和饮料',pts:[['配菜','rice|salad','Rice or salad?'],['饮料','water|juice|tea|coffee|wine|beer|cola|drink','And what would you like to drink?']],m:'Salad, please, and a glass of orange juice.'},
  {n:'How was everything?',zh:'评价一句，要求结账，问能否分开付',pts:[['评价','delicious|great|good|lovely|nice|excellent|bit','Did you enjoy your meal?'],['结账','bill|check|pay|split|separate','Would you like anything else, or the bill?']],m:'It was delicious, thank you. Could we have the bill, and is it possible to pay separately?'}]},
{ t:'咖啡店外带', role:'咖啡师', goal:'点一杯中杯热拿铁换燕麦奶、少糖，加一个三明治加热，外带。', turns:[
  {n:'Hi, what can I get for you?',zh:'中杯热拿铁',pts:[['饮品','latte|coffee|cappuccino','What would you like to drink?'],['大小','medium|small|large|regular','What size would you like?']],m:'Hi, could I get a medium hot latte, please?'},
  {n:'Sure. What kind of milk would you like, and any sugar?',zh:'燕麦奶、少糖',pts:[['奶','oat|soy|milk|skimmed','What kind of milk?'],['糖','sugar|sweet','And sugar?']],m:'Oat milk, please, and just a little sugar.'},
  {n:'Anything to eat with that?',zh:'要三明治并加热',pts:[['食物','sandwich|cake|muffin|croissant','Would you like a sandwich or a cake?'],['加热','heat|warm|toast|hot','Shall I heat it up for you?']],m:'A cheese sandwich, please. Could you heat it up?'},
  {n:'Is that for here or to take away? And can I take a name for the order?',zh:'外带并报名字',pts:[['外带','take ?away|to go|take it|takeaway|take out','Is it for here or to go?'],['名字','name|it\'s|it is|I\'m','And your name, please?']],m:'To take away, please. The name is Smith, S-M-I-T-H.'}]},
{ t:'地铁站问路和充值', role:'站务员', goal:'要去大学站，问怎么换乘、多久到，充值 20 镑。', turns:[
  {n:'Hello, do you need any help?',zh:'问怎么去大学站',pts:[['目的地','university','Where are you going?'],['询问路线','how|which line|way|get to','Would you like to know which line to take?']],m:'Yes, please. How do I get to University station?'},
  {n:'Take the blue line to Central, then change to the red line. It is the fourth stop.',zh:'复述路线确认',pts:[['蓝线和换乘站','blue|central','Did you get the first part?'],['红线或第四站','red|fourth|four','And after Central?']],m:'So the blue line to Central, and then the red line for four stops. Is that right?'},
  {n:'That is right.',zh:'问要多久，有没有扶梯或直梯（带着行李）',pts:[['所需时间','how long|minutes|time','Would you like to know how long it takes?'],['电梯','lift|elevator|escalator|luggage|suitcase','Do you need step-free access?']],m:'How long does it take? And is there a lift? I have a heavy suitcase.'},
  {n:'About twenty-five minutes, and the lift is behind the ticket machines. Anything else?',zh:'给交通卡充值 20 镑',pts:[['充值','top up|add|recharge|put|card','Do you need to top up your card?'],['金额','twenty|20','How much would you like to add?']],m:'Yes, I\'d like to top up my card with twenty pounds, please.'}]},
{ t:'机场安检', role:'安检员', goal:'取出电脑和液体，解释包里的硬盘和小工具，配合复查。', turns:[
  {n:'Good morning. Any laptops or liquids in your bag?',zh:'有电脑和一瓶水，问水怎么处理',pts:[['电脑','laptop|computer','Do you have a laptop?'],['液体','water|liquid|bottle','Any liquids?']],m:'Yes, I have a laptop and a bottle of water. Should I throw the water away?'},
  {n:'Yes, please finish it or leave it here. Put the laptop in a separate tray.',zh:'确认，并问要不要脱外套、解皮带',pts:[['询问外套等','jacket|coat|belt|shoes|phone|watch|take off','Do you have any other question before you go through?']],m:'All right. Do I need to take off my jacket and belt as well?'},
  {n:'Just the jacket. Excuse me, is this your bag? We need to check it.',zh:'承认是自己的包，同意检查',pts:[['确认是自己的','yes|mine|my bag','Is this bag yours?'],['同意','go ahead|of course|sure|please|no problem|fine|check','May I open it?']],m:'Yes, it\'s mine. Please go ahead.'},
  {n:'What is this small metal box with a cable?',zh:'说明是移动硬盘，里面是研究资料',pts:[['是什么','hard (drive|disk)|disk|drive|storage','What is it exactly?'],['用途','data|research|file|work|back ?up|study|store|photo','What do you use it for?']],m:'It is a portable hard drive. I use it to back up my research files.'},
  {n:'Thank you. You can pack your things. Have a good flight.',zh:'道谢，问登机口方向',pts:[['道谢','thank','You are welcome. Anything else?'],['询问登机口','gate|where|which way','Do you know where your gate is?']],m:'Thank you. Could you tell me which way gate twelve is?'}]},
{ t:'给本科生讲一堂短课', role:'学生', goal:'用 4 轮讲清“为什么焊缝跟踪需要传感器”，并回答提问。', turns:[
  {n:'Good morning. What are we going to learn today?',zh:'问好，说明主题和课程安排',pts:[['主题','sensor|seam|weld|track','Sorry, what is the topic today?'],['结构提示','first|then|after|finally|start|begin|two|three|part','How is the class organised?']],m:'Good morning, everyone. Today we will look at why seam tracking needs a sensor. First I will explain the problem, then I will show an example, and finally I will take questions.'},
  {n:'Why can the robot not just follow a fixed path?',zh:'解释：工件有误差、受热变形',pts:[['原因','error|differ|position|deform|heat|gap|bend|vary|varies|move|assembl|tolerance','What changes from one part to another?'],['因果连接','because|so|therefore|as a result|which means|that is why','So what happens to the weld?']],m:'Because no two parts are exactly the same. They are assembled with small errors, and heat makes the metal deform. As a result, a fixed path may miss the joint.'},
  {n:'Could you give us an example from everyday life?',zh:'打一个生活中的比方',pts:[['举例','example|imagine|like|similar|suppose|think of','Could you compare it with something we know?'],['对应回主题','sensor|robot|eye|see|camera|look|laser','And how is that similar to the robot?']],m:'Imagine driving on a winding road at night. You need headlights to see the road ahead. The sensor is like the headlights: it sees the joint before the torch gets there.'},
  {n:'What if the sensor sees a scratch instead of the joint?',zh:'承认会出错，说明怎么检查',pts:[['承认局限','can|may|might|happen|good question|mistake|wrong|error|possible','Can that really happen?'],['检查办法','compare|check|history|previous|reference|image|measure|several|consisten','How would you find out?']],m:'Good question. That can happen, because a scratch may look like an edge. We compare the measurement with previous points and check it against an independent reference.'},
  {n:'That makes sense. Is there anything we should remember?',zh:'一句话总结，布置下一步',pts:[['总结','remember|summary|sum up|main|key|conclusion|in short','What is the main point?'],['下一步或致谢','next|homework|question|read|thank|week','Is there anything to do before the next class?']],m:'To sum up, the path must follow the real joint, not the drawing. For next week, please think of one more situation where a sensor could be fooled. Thank you.'}]},
{ t:'和导师第一次线上见面', role:'教授', goal:'寒暄、简短介绍、约定下一步材料。', turns:[
  {n:'Hello, can you hear me clearly?',zh:'确认声音，感谢对方抽时间',pts:[['确认声音','hear|clear|yes','Is my voice clear?'],['感谢','thank|appreciate|nice to meet|pleasure','Nice to meet you.']],m:'Yes, I can hear you clearly. Thank you for taking the time to meet me.'},
  {n:'Could you briefly tell me what you are working on?',zh:'两三句说清研究主题',pts:[['主题','weld|seam|robot|laser|sensor','Which field is that in?'],['难点或目标','because|challenge|problem|difficult|goal|aim|gap|error','What makes it difficult?']],m:'I work on online seam tracking for robotic laser welding. The main challenge is telling a real change in the joint from a measurement error.'},
  {n:'Interesting. Sorry, the connection was bad. Could you repeat the last part?',zh:'换一种说法重复',pts:[['重复或改述','of course|sure|I said|I mean|in other words|the (main|key)|what I','Could you say the last sentence again?']],m:'Of course. In other words, the system must decide whether the joint has really changed or the sensor has made a mistake.'},
  {n:'I see. What would you like from this meeting?',zh:'问是否有名额与经费，提出发材料',pts:[['名额或经费','position|funding|funded|opening|vacanc|student','Are you asking about a position?'],['后续材料','send|email|CV|summary|proposal','Would you like to send me something?']],m:'I would like to know whether you expect a funded PhD position for next autumn. If so, may I send you my CV and a one-page research summary?'}]},
{ t:'酒店入住出问题', role:'前台', goal:'办理入住，发现房型不对且空调坏了，争取换房。', turns:[
  {n:'Good evening, welcome. How can I help?',zh:'说有预订，报姓名和天数',pts:[['预订','reserv|book|check in','Do you have a booking?'],['天数','night|day|until','How many nights are you staying?']],m:'Good evening. I have a reservation under Smith for three nights.'},
  {n:'Thank you. I have a twin room for you on the second floor.',zh:'指出订的是单人大床房',pts:[['指出不符','but|actually|booked|double|single|mistake|wrong|asked','Is that the room you booked?']],m:'Actually, I booked a double room. Here is my confirmation email.'},
  {n:'I am sorry about that. Here is the key to a double room. ... Hello again, is everything all right?',zh:'反映空调坏了',pts:[['问题','air ?con|heating|heater|broken|not work|doesn\'t work|noisy','What is the problem with the room?']],m:'I\'m afraid the air conditioning doesn\'t work, and the room is very hot.'},
  {n:'I do apologise. We can send someone to repair it tomorrow morning.',zh:'礼貌坚持今晚换房',pts:[['说明不能等','tonight|tomorrow|sleep|too (hot|late)|wait|early','Could you wait until tomorrow?'],['提出换房','another room|different room|change|move|switch|upgrade','What would you like us to do?']],m:'I have an early meeting, so I can\'t wait until tomorrow. Could you move me to another room tonight, please?'}]}
];


const IV_CATS=["英文面试"], INTERVIEW=[
  {
    "c": 0,
    "zh": "介绍自己",
    "q": "Tell me about yourself and one thing you enjoy learning.",
    "sec": 45,
    "pts": [
      [
        "介绍自己",
        "I am|I study|I work",
        "What do you do?"
      ],
      [
        "兴趣",
        "enjoy|like|love",
        "What do you enjoy?"
      ]
    ],
    "ref": "I am a student. I enjoy learning how maps tell stories about cities.",
    "tip": "用一件具体的小事开始。"
  },
  {
    "c": 0,
    "zh": "克服困难",
    "q": "Tell me about a difficult task and how you handled it.",
    "sec": 60,
    "pts": [
      [
        "挑战",
        "difficult|problem|hard",
        "What was the problem?"
      ],
      [
        "行动",
        "tried|asked|practised",
        "How did you respond?"
      ]
    ],
    "ref": "I found public speaking difficult. I practised with a friend and asked for feedback.",
    "tip": "说清遇到的问题和采取的行动。"
  },
  {
    "c": 0,
    "zh": "未来的计划",
    "q": "What would you like to achieve next year and why?",
    "sec": 45,
    "pts": [
      [
        "计划",
        "want|plan|would like",
        "What is your goal?"
      ],
      [
        "理由",
        "because|so that",
        "Why is this important?"
      ]
    ],
    "ref": "I plan to join a conversation club because I want to meet new people.",
    "tip": "给出理由和可行的一步。"
  }
];
const MOCK=[0,1,2], PHASES=[["2000-01-01","2199-12-31","碎片时间","从十分钟开始，给今天留一点英语。"]];
PICS.push(...[
  {
    "id": "perk",
    "t": "中央咖啡馆",
    "q": "Where would you sit at Central Perk? Describe the room and imagine what will happen next.",
    "v": [
      [
        "orange sofa",
        "橙色沙发"
      ],
      [
        "coffee table",
        "茶几"
      ],
      [
        "mug",
        "马克杯"
      ],
      [
        "guitar",
        "吉他"
      ],
      [
        "microphone",
        "麦克风"
      ],
      [
        "window",
        "窗户"
      ]
    ],
    "series": true,
    "lines": [
      "An orange sofa faces a low coffee table.",
      "Someone has left a mug near the window.",
      "A guitar stands next to the microphone."
    ],
    "translations": [
      "一张橙色沙发正对着矮茶几。",
      "有人在窗边留下了一个马克杯。",
      "麦克风旁立着一把吉他。"
    ],
    "ref": "The orange sofa makes this coffee shop feel like a living room. A mug is sitting on the coffee table. On the right, a guitar stands beside a microphone. I would sit near the window and wait for Phoebe to sing.",
    "pts": [
      [
        "橙色沙发等标志物",
        "sofa",
        "Which detail helps you recognise the scene?"
      ],
      [
        "描述场景细节",
        "guitar",
        "What else can you see?"
      ],
      [
        "说清位置关系",
        "beside|next to|on the|behind|near|under|at the|foreground|above|around|in front",
        "Where is it?"
      ],
      [
        "补充推测或建议",
        "sing|would|could|maybe|think|probably",
        "Where might Phoebe perform?"
      ]
    ]
  },
  {
    "id": "monica",
    "t": "莫妮卡的公寓",
    "q": "Describe Monica's kitchen. How can you tell that someone is getting ready for dinner?",
    "v": [
      [
        "purple door",
        "紫色的门"
      ],
      [
        "yellow frame",
        "黄色相框"
      ],
      [
        "fridge",
        "冰箱"
      ],
      [
        "cupboard",
        "橱柜"
      ],
      [
        "pot",
        "锅"
      ],
      [
        "dining table",
        "餐桌"
      ]
    ],
    "series": true,
    "lines": [
      "There is a yellow frame on the purple door.",
      "The fridge is beside a blue cupboard.",
      "A pot is steaming near the dining table."
    ],
    "translations": [
      "紫色的门上挂着一个黄色相框。",
      "冰箱在蓝色橱柜旁边。",
      "餐桌旁的一口锅正冒着热气。"
    ],
    "ref": "I recognise the purple door and the yellow frame around the peephole. The fridge is beside a blue cupboard. A pot is steaming behind the dining table. I think Monica is expecting guests because two plates are already out.",
    "pts": [
      [
        "紫色的门等标志物",
        "door",
        "Which detail helps you recognise the scene?"
      ],
      [
        "描述场景细节",
        "pot",
        "What else can you see?"
      ],
      [
        "说清位置关系",
        "beside|next to|on the|behind|near|under|at the|foreground|above|around|in front",
        "Where is it?"
      ],
      [
        "补充推测或建议",
        "guests|would|could|maybe|think|probably",
        "What suggests that someone is coming over?"
      ]
    ]
  },
  {
    "id": "roomies",
    "t": "乔伊和钱德勒的客厅",
    "q": "Describe the two seats. What might the flatmates do on a quiet evening?",
    "v": [
      [
        "recliner",
        "躺椅"
      ],
      [
        "footrest",
        "脚托"
      ],
      [
        "remote control",
        "遥控器"
      ],
      [
        "television",
        "电视机"
      ],
      [
        "pizza box",
        "披萨盒"
      ],
      [
        "floor lamp",
        "落地灯"
      ]
    ],
    "series": true,
    "lines": [
      "Each recliner has a large footrest.",
      "The remote control is beside the pizza box.",
      "A floor lamp stands next to the television."
    ],
    "translations": [
      "每张躺椅都配有宽大的脚托。",
      "遥控器在披萨盒旁边。",
      "电视机旁边立着一盏落地灯。"
    ],
    "ref": "There are two matching recliners with wide footrests. A floor lamp stands near the television. I can see a remote control and a pizza box in the foreground. I think Joey and Chandler are ready for a film night.",
    "pts": [
      [
        "躺椅等标志物",
        "recliner",
        "Which detail helps you recognise the scene?"
      ],
      [
        "描述场景细节",
        "television",
        "What else can you see?"
      ],
      [
        "说清位置关系",
        "beside|next to|on the|behind|near|under|at the|foreground|above|around|in front|in the foreground",
        "Where is it?"
      ],
      [
        "补充推测或建议",
        "film|would|could|maybe|think|probably",
        "How might the flatmates spend the evening?"
      ]
    ]
  },
  {
    "id": "pivot",
    "t": "搬沙发的楼梯间",
    "q": "Explain why the sofa is stuck. What instructions would you give the friends?",
    "v": [
      [
        "staircase",
        "楼梯"
      ],
      [
        "sofa",
        "沙发"
      ],
      [
        "handrail",
        "扶手"
      ],
      [
        "corner",
        "拐角"
      ],
      [
        "cardboard box",
        "纸箱"
      ],
      [
        "wall light",
        "壁灯"
      ]
    ],
    "series": true,
    "lines": [
      "The sofa is stuck on the staircase.",
      "The handrail makes it hard to turn the corner.",
      "A cardboard box sits below the wall light."
    ],
    "translations": [
      "沙发卡在楼梯上了。",
      "扶手让转弯变得很困难。",
      "壁灯下面放着一个纸箱。"
    ],
    "ref": "Three friends are trying to move a sofa up a narrow staircase. The handrail leaves little room at the corner. There is a cardboard box under the wall light. I would ask them to pause and measure the gap before turning.",
    "pts": [
      [
        "楼梯等标志物",
        "stair",
        "Which detail helps you recognise the scene?"
      ],
      [
        "描述场景细节",
        "corner",
        "What else can you see?"
      ],
      [
        "说清位置关系",
        "beside|next to|on the|behind|near|under|at the|foreground|above|around|in front",
        "Where is it?"
      ],
      [
        "补充推测或建议",
        "pause|would|could|maybe|think|probably",
        "What should the friends do next?"
      ]
    ]
  }
]);
if (typeof module !== 'undefined') module.exports = { SENTS, PICS, TALKS, TASKS, INTERVIEW, MOCK, PHASES };
