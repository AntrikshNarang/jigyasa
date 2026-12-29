-- Add human-approved 4-section dns-tls-cdn-en curated course (System Design · English).
-- Version: 202612290006
-- Rollback script: supabase/rollbacks/202612290006_rollback.sql

alter table public.courses disable trigger trg_courses_publish_immutability;

insert into public.courses (slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, sections_json, reviewed, published_at)
values (
  'dns-tls-cdn-en',
  null,
  'curated',
  'System Design',
  'System Design: How DNS, TLS, and CDNs deliver web pages fast',
  'How DNS resolution, TLS handshakes, and CDN edge caching work together when a browser loads a website',
  'en',
  'en',
  12,
  $outline$[
  {
    "id": "section-1",
    "title": "DNS resolution fundamentals",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-2",
    "title": "TLS handshake basics",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-3",
    "title": "CDN edge caching basics",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  },
  {
    "id": "section-4",
    "title": "How DNS, TLS, and CDN interact",
    "estimatedMinutes": 3,
    "exerciseType": "concept_check",
    "skippable": false,
    "skipped": false,
    "expanded": false
  }
]$outline$::jsonb,
  $sections${
  "section-1": {
    "objectiveId": "section-1",
    "locale": "en",
    "title": "DNS resolution fundamentals",
    "instruction": "A browser first sends a DNS query to a resolver, which returns the IP address of the nearest CDN edge server. The browser then opens a TLS connection to that IP address, and the CDN edge server checks its cache before serving the response. If the object is cached, the edge server returns it immediately without contacting the origin server. For example, a DNS query for example.com returns 198.51.100.10, and the browser then connects to that IP to fetch a cached image in 45 ms.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "If a browser queries DNS for blog.example.com and receives 203.0.113.5, which server does the browser connect to first for the TLS handshake?",
    "options": [
      {
        "id": "option-1",
        "label": "The origin server directly"
      },
      {
        "id": "option-2",
        "label": "203.0.113.5"
      },
      {
        "id": "option-3",
        "label": "198.51.100.10"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "The browser must use the IP address returned by the DNS query to establish the TCP and TLS connection.",
      "Think about which address the browser receives before it attempts to fetch any content or check a cache."
    ],
    "explanation": "The browser uses the IP address returned by DNS as the destination for the TLS handshake, so it connects to 203.0.113.5 before any cache check occurs.",
    "flow": {
      "nodes": [
        {
          "id": "a1",
          "kind": "input",
          "label": "browser query",
          "detail": "user types a URL into the browser"
        },
        {
          "id": "a2",
          "kind": "process",
          "label": "recursive resolver query",
          "detail": "local resolver asks root, TLD, and authoritative servers"
        },
        {
          "id": "a3",
          "kind": "process",
          "label": "name server response",
          "detail": "authoritative server returns the IP address"
        },
        {
          "id": "a4",
          "kind": "decision",
          "label": "tls needed?",
          "detail": "check if the site uses HTTPS or HTTP"
        },
        {
          "id": "a5",
          "kind": "process",
          "label": "tls handshake",
          "detail": "client and server exchange keys and certificates"
        },
        {
          "id": "a6",
          "kind": "output",
          "label": "cdn edge cache hit",
          "detail": "cached content served from nearest edge node"
        }
      ],
      "edges": [
        {
          "from": "a1",
          "to": "a2",
          "label": "send query to resolver",
          "animated": true
        },
        {
          "from": "a2",
          "to": "a3",
          "label": "query chain",
          "animated": true
        },
        {
          "from": "a3",
          "to": "a4",
          "label": "get ip address",
          "animated": true
        },
        {
          "from": "a4",
          "to": "a5",
          "label": "yes",
          "animated": true
        },
        {
          "from": "a4",
          "to": "a6",
          "label": "no",
          "animated": true
        },
        {
          "from": "a5",
          "to": "a6",
          "label": "complete",
          "animated": true
        }
      ],
      "steps": [
        {
          "activeNodeId": "a1",
          "caption": "Start with the browser query."
        },
        {
          "activeNodeId": "a2",
          "caption": "Trace the recursive resolver query through root, TLD, and authoritative servers."
        },
        {
          "activeNodeId": "a3",
          "caption": "Receive the name server response with the IP address."
        },
        {
          "activeNodeId": "a4",
          "caption": "Check if TLS is needed for the site."
        },
        {
          "activeNodeId": "a5",
          "caption": "Perform the TLS handshake if required."
        }
      ]
    }
  },
  "section-2": {
    "objectiveId": "section-2",
    "locale": "en",
    "title": "TLS handshake basics",
    "instruction": "A TLS handshake establishes an encrypted channel between the browser and the CDN edge server after DNS provides the IP address. During this exchange, the client and server negotiate cipher suites and verify certificates to ensure confidentiality and authenticity. Once the handshake completes, the browser can send the HTTP request for the object over the secured connection. For example, after DNS resolves cdn.example.com to 203.0.113.5, the TLS handshake takes 150 milliseconds, and then the browser requests /image.jpg over the encrypted channel.",
    "activityId": "concept-check",
    "flow": {
      "nodes": [
        {
          "id": "a1",
          "kind": "input",
          "label": "browser request",
          "detail": "initiates connection to target domain"
        },
        {
          "id": "a2",
          "kind": "process",
          "label": "dns lookup",
          "detail": "resolves domain to ip address"
        },
        {
          "id": "a3",
          "kind": "process",
          "label": "tls handshake",
          "detail": "negotiates encryption parameters"
        },
        {
          "id": "a4",
          "kind": "process",
          "label": "cdn fetch",
          "detail": "requests object from edge cache"
        },
        {
          "id": "a5",
          "kind": "output",
          "label": "content delivery",
          "detail": "serves encrypted response to browser"
        }
      ],
      "edges": [
        {
          "from": "a1",
          "to": "a2",
          "label": "triggers",
          "animated": false
        },
        {
          "from": "a2",
          "to": "a3",
          "label": "provides",
          "animated": false
        },
        {
          "from": "a3",
          "to": "a4",
          "label": "enables",
          "animated": false
        },
        {
          "from": "a4",
          "to": "a5",
          "label": "returns",
          "animated": false
        },
        {
          "from": "a5",
          "to": "a1",
          "label": "completes",
          "animated": false
        }
      ],
      "steps": [
        {
          "activeNodeId": "a5",
          "caption": "The browser receives the final encrypted content after the TLS handshake and CDN fetch complete."
        },
        {
          "activeNodeId": "a2",
          "caption": "The browser triggers a DNS lookup to resolve the domain name into an IP address."
        },
        {
          "activeNodeId": "a4",
          "caption": "The edge server uses the TLS session to fetch the object from the CDN cache."
        },
        {
          "activeNodeId": "a5",
          "caption": "The CDN returns the cached object, completing the delivery cycle."
        }
      ]
    },
    "formatLabel": "Lesson, interactive flow and question",
    "predictionQuestion": "A user requests https://cdn.example.com/video.mp4 and DNS returns 203.0.113.10. The TLS handshake takes 200 milliseconds. If the edge server has a cached copy with a remaining TTL of 300 seconds, what happens next?",
    "options": [
      {
        "id": "option-1",
        "label": "The edge server serves the cached video directly without contacting the origin."
      },
      {
        "id": "option-2",
        "label": "The edge server forwards the request to the origin because the TTL expired."
      },
      {
        "id": "option-3",
        "label": "The edge server returns a 404 error because the cached object is missing."
      }
    ],
    "correctOptionId": "option-1",
    "hints": [
      "Focus on whether the cached copy is still within its valid time window.",
      "Consider whether the edge server needs to reach the origin when the TTL has not run out."
    ],
    "explanation": "The edge server checks the cached object and sees the remaining TTL of 300 seconds is greater than 0, so the copy is fresh. Because the copy is fresh, the edge server serves it directly without contacting the origin server, and the TLS handshake time is irrelevant to the caching decision."
  },
  "section-3": {
    "objectiveId": "section-3",
    "locale": "en",
    "title": "CDN edge caching basics",
    "instruction": "A CDN edge server stores a copy of a static asset close to the user so the origin does not have to send it again. When the browser requests that asset, DNS resolves to the edge server IP, and a TLS handshake then encrypts the request and response. For example, if the edge server already has the file and the browser sends a GET request, the edge server returns the file in 120 ms without contacting the origin. This means the round-trip time is limited to the browser-to-edge path only.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "A user in Mumbai requests a video file from a CDN edge server that already has the copy. The browser resolves to the edge IP and completes TLS in 150 ms. How long does the origin server involvement add to the total latency if the edge serves directly from cache?",
    "options": [
      {
        "id": "option-1",
        "label": "300 ms"
      },
      {
        "id": "option-2",
        "label": "0 ms"
      },
      {
        "id": "option-3",
        "label": "150 ms"
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "Think about whether the origin is contacted when the cache already holds the requested object.",
      "Consider what happens to the origin round-trip time when the edge server serves from its local copy."
    ],
    "explanation": "The edge server already holds the file, so it does not need to contact the origin. The total latency is just the browser-to-edge round-trip, which is 150 ms. No extra time is added by the origin because the cached copy satisfies the request locally at the edge.",
    "flow": {
      "nodes": [
        {
          "id": "a1",
          "kind": "input",
          "label": "client request",
          "detail": "origin server receives initial query"
        },
        {
          "id": "a2",
          "kind": "process",
          "label": "dns lookup",
          "detail": "resolve hostname to edge ip"
        },
        {
          "id": "a3",
          "kind": "process",
          "label": "tls handshake",
          "detail": "establish encrypted tunnel to edge"
        },
        {
          "id": "a4",
          "kind": "output",
          "label": "cached response",
          "detail": "edge serves stored object"
        },
        {
          "id": "a5",
          "kind": "process",
          "label": "cache lookup",
          "detail": "check if object exists locally"
        },
        {
          "id": "a6",
          "kind": "decision",
          "label": "cache hit?",
          "detail": "yes leads to edge serve, no to origin fetch"
        }
      ],
      "edges": [
        {
          "from": "a1",
          "to": "a2",
          "label": "triggers dns lookup",
          "animated": true
        },
        {
          "from": "a2",
          "to": "a3",
          "label": "enables secure path",
          "animated": true
        },
        {
          "from": "a3",
          "to": "a5",
          "label": "prepares for lookup",
          "animated": false
        },
        {
          "from": "a5",
          "to": "a6",
          "label": "checks local store",
          "animated": false
        },
        {
          "from": "a6",
          "to": "a4",
          "label": "hit returns data",
          "animated": true
        },
        {
          "from": "a6",
          "to": "a5",
          "label": "miss fetches origin",
          "animated": true
        }
      ],
      "steps": [
        {
          "activeNodeId": "a4",
          "caption": "Begin with the final cached response at the edge server."
        },
        {
          "activeNodeId": "a1",
          "caption": "Trace backwards to the original client request that started the flow."
        },
        {
          "activeNodeId": "a3",
          "caption": "Show how TLS handshake creates the encrypted tunnel needed for the lookup."
        },
        {
          "activeNodeId": "a6",
          "caption": "Decide whether the edge cache contains the requested object."
        },
        {
          "activeNodeId": "a5",
          "caption": "If there is no hit, the system performs a cache lookup to find the object."
        }
      ]
    }
  },
  "section-4": {
    "objectiveId": "section-4",
    "locale": "en",
    "title": "How DNS, TLS, and CDN interact",
    "instruction": "A browser loads https://example.com/page.html by first sending a DNS query to resolve the domain to the IP address of the nearest CDN edge server. Once the IP is returned, the browser opens a TCP connection to that edge server and performs a TLS handshake to encrypt the HTTP request. After the encrypted session is ready, the browser sends the request for page.html and the edge server checks its cache before forwarding to the origin if needed. This flow ensures low latency because the user connects to a geographically close edge rather than the origin.",
    "activityId": "concept-check",
    "formatLabel": "Short lesson and one question",
    "predictionQuestion": "If a user in Mumbai requests https://shop.example.com/item.jpg and the DNS resolver returns the IP of a CDN edge server in Singapore, what is the most likely outcome after the TLS handshake completes?",
    "options": [
      {
        "id": "option-1",
        "label": "The origin server in Mumbai sends the file directly to the browser."
      },
      {
        "id": "option-2",
        "label": "The edge server in Singapore serves item.jpg from cache if available, minimizing latency."
      },
      {
        "id": "option-3",
        "label": "The browser skips TLS because the edge is close."
      }
    ],
    "correctOptionId": "option-2",
    "hints": [
      "Consider where the browser sends the HTTP request after DNS and TLS are complete.",
      "Think about whether the origin is contacted when the edge already has the file."
    ],
    "explanation": "The browser connects to the Singapore edge server, completes TLS, and requests item.jpg. Because the edge server is close to the user, the round-trip time is low. If the file is cached, it is served directly from the edge without contacting the origin.",
    "flow": {
      "nodes": [
        {
          "id": "a1",
          "kind": "input",
          "label": "user types URL",
          "detail": "learner enters a URL like example.com"
        },
        {
          "id": "a2",
          "kind": "process",
          "label": "DNS query sent",
          "detail": "resolver asks authoritative nameservers"
        },
        {
          "id": "a3",
          "kind": "process",
          "label": "CDN edge IP returned",
          "detail": "A record points to nearest edge node"
        },
        {
          "id": "a4",
          "kind": "process",
          "label": "TCP connection to edge",
          "detail": "browser opens TCP to the edge IP"
        },
        {
          "id": "a5",
          "kind": "output",
          "label": "HTTPS request sent",
          "detail": "TLS handshake completes and request goes to origin if needed"
        },
        {
          "id": "a6",
          "kind": "decision",
          "label": "cache hit or miss",
          "detail": "edge checks if content is cached"
        }
      ],
      "edges": [
        {
          "from": "a1",
          "to": "a2",
          "label": "triggers",
          "animated": false
        },
        {
          "from": "a2",
          "to": "a3",
          "label": "resolves to",
          "animated": false
        },
        {
          "from": "a3",
          "to": "a4",
          "label": "connects to",
          "animated": false
        },
        {
          "from": "a4",
          "to": "a6",
          "label": "opens",
          "animated": false
        },
        {
          "from": "a6",
          "to": "a5",
          "label": "cache hit",
          "animated": false
        },
        {
          "from": "a6",
          "to": "a5",
          "label": "cache miss",
          "animated": false
        },
        {
          "from": "a6",
          "to": "a5",
          "label": "cache miss",
          "animated": false
        }
      ],
      "steps": [
        {
          "activeNodeId": "a1",
          "caption": "The learner starts by typing a URL into the browser."
        },
        {
          "activeNodeId": "a2",
          "caption": "The browser sends a DNS query to find the server address."
        },
        {
          "activeNodeId": "a3",
          "caption": "The DNS response returns a CDN edge IP address."
        },
        {
          "activeNodeId": "a6",
          "caption": "The browser opens a TCP connection and the edge checks its cache."
        },
        {
          "activeNodeId": "a5",
          "caption": "The browser completes the TLS handshake and sends the HTTPS request."
        }
      ]
    }
  }
}$sections$::jsonb,
  true,
  now()
)
on conflict (slug) do update set
  topic = excluded.topic,
  title = excluded.title,
  goal = excluded.goal,
  locale = excluded.locale,
  course_language = excluded.course_language,
  estimated_minutes = excluded.estimated_minutes,
  outline_json = excluded.outline_json,
  sections_json = excluded.sections_json,
  reviewed = true,
  updated_at = now();

alter table public.courses enable trigger trg_courses_publish_immutability;
