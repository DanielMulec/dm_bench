import { z } from "zod";

const largestIdLength = 100;

/* An id as it travels. The Host issues the ids of Projects, Sessions, items and permission
   requests. A Client gives each request and each attach an id of its own, and the Host repeats
   it in the response or in the snapshot parts, which is how the Client knows what they answer.

   A Client keeps its ids unique among its open requests and attaches. A second request or attach
   whose id is still open on the connection is answered with invalidMessage in a response
   without an id, so that it is not a second response with that id (docs/host-lifecycle.md,
   the cell refuseDuplicateId). */
const idSchema = z.string().nonempty().max(largestIdLength);

export { idSchema };
