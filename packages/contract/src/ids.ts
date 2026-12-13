import { z } from "zod";

const largestIdLength = 100;

/* An id as it travels. The Host issues the ids of Projects, Sessions, items and permission
   requests. A Client gives each request and each attach an id of its own, and the Host repeats
   it in the response or in the snapshot parts, which is how the Client knows what they answer.

   A Client keeps its ids unique among its open requests and attaches. What the Host does with a
   second request whose id is still open is a cell of its lifecycle table (ticket 3): answering
   it with a failure would itself be a second response with that id. */
const idSchema = z.string().nonempty().max(largestIdLength);

export { idSchema };
